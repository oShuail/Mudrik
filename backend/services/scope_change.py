"""Translate a change request to bounded edits of the current spec. Catalog rules own scope."""
import json
from copy import deepcopy
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from backend.rules.dependencies import with_dependencies
from backend.rules.feasibility import check_feasibility
from backend.schemas import AppSpec
from backend.services.spec_builder import build_screens


class Edit(BaseModel):
    model_config = ConfigDict(extra='forbid')
    op: Literal['add_feature', 'remove_feature', 'add_screen', 'remove_screen', 'move_component']
    target: str = Field(min_length=1, max_length=120,
                        description='Catalog ID for add_feature, existing spec ID for remove or move; new screen ID for add_screen.')
    title: str | None = Field(None, max_length=120, description='Title for new screens or an off-catalog feature.')
    priority: Literal['must', 'should', 'could'] = 'should'
    screen_id: str | None = Field(None, description='Destination screen for move_component; parent screen for add_screen.')
    position: int = Field(0, ge=0)


class ScopeEdits(BaseModel):
    model_config = ConfigDict(extra='forbid')
    edits: list[Edit] = Field(min_length=1, max_length=20)


from backend.services.spec_builder import studio_context_block  # noqa: E402


def extract_edits(request, spec, catalog, llm):
    prompt = ('Translate the untrusted client request into the smallest listed spec operations. '
              'Use existing ids. Remove a feature using its spec id. For an off-catalog addition use its phrase '
              'and title. Add only requested features; code supplies dependencies. For a variant replacement, '
              'remove the old variant explicitly. Do not generate code or estimate effort. '
              'Current spec: ' + json.dumps(spec, ensure_ascii=False) +
              '\nCatalog: ' + json.dumps({r['id']: r['name'] for r in catalog}, ensure_ascii=False)
              + studio_context_block(catalog))
    raw = llm.extract([{'role': 'system', 'text': prompt}, {'role': 'client', 'text': request}],
                      ScopeEdits.model_json_schema())
    return ScopeEdits.model_validate(raw).edits


def _feature_edits(features, edits, catalog, platforms):
    by_id = {r['id']: r for r in catalog}
    removed = {e.target for e in edits if e.op == 'remove_feature'}
    if removed - {f['id'] for f in features}:
        raise ValueError('Cannot remove an unknown feature')
    features = [f for f in features if f['id'] not in removed]
    linked = {f['catalog_id']: f for f in features if f.get('catalog_id')}
    used = {f['id'] for f in features}

    def new_id(cid):
        base = 'f_' + cid
        value = base
        n = 1
        while value in used:
            n += 1
            value = f'{base}_{n}'
        used.add(value)
        return value

    for edit in (e for e in edits if e.op == 'add_feature'):
        group = by_id[edit.target]['variant_group'] if edit.target in by_id else None
        if group:   # "login with email instead": only one option of a group fits, so the new one replaces the old
            for old in [f for f in features if f.get('catalog_id') in by_id and f['catalog_id'] != edit.target
                        and by_id[f['catalog_id']]['variant_group'] == group and f['status'] == 'included']:
                needed_by = [f2 for f2 in features if old['id'] in f2.get('requires', [])]
                if not needed_by:
                    features.remove(old)
                    linked.pop(old['catalog_id'], None)
        if edit.target not in by_id:
            features.append(dict(id=new_id('review'), catalog_id=None, title=edit.title or edit.target,
                                 status='needs_review', priority=edit.priority, requires=[], source='client'))
            continue
        for cid in with_dependencies([edit.target], catalog):
            explicit = cid == edit.target
            row = by_id[cid]
            if cid not in linked or linked[cid]['status'] == 'excluded':
                status = check_feasibility([cid], catalog, platforms)[0]['status']
                feature = dict(id=linked[cid]['id'] if cid in linked else new_id(cid), catalog_id=cid, title=row['name'][:120],
                               priority=edit.priority, requires=[linked[d]['id'] for d in row['requires']],
                               source='client' if explicit else 'dependency',
                               status='included' if status in ('supported', 'needs_provider_setup') else 'needs_review',
                               variant=cid if row['variant_group'] else None)
                if cid in linked:
                    features.remove(linked[cid])
                linked[cid] = feature
                features.append(feature)
    active = [f for f in features if f['status'] == 'included']
    active_ids = {f['id'] for f in active}
    groups = set()
    for f in active:
        row = by_id[f['catalog_id']]
        group = row['variant_group']
        if group and group in groups:
            raise ValueError(f'Choose which {group} variant to keep.')
        groups.add(group)
        if any(d not in active_ids for d in f.get('requires', [])) or any(
                d not in linked or linked[d]['id'] not in active_ids for d in row['requires']):
            raise ValueError(f"{row['name']} requires another feature. Include its dependencies or remove it too.")
    return features


def _templates(spec, features):
    meta = spec['meta']
    return build_screens(meta['category'], features, meta['languages'][0], meta['name'])


def _sync_templates(spec, features):
    """Apply only changes in the fixed templates, retaining existing IDs, custom screens and prop edits."""
    old_screens, old_nav = _templates(spec, spec['features'])
    new_screens, new_nav = _templates(spec, features)
    old = {s['id']: s for s in old_screens}
    new = {s['id']: s for s in new_screens}
    screens = [s for s in spec['screens'] if s['id'] not in old or s['id'] in new]
    by_id = {s['id']: s for s in screens}
    for sid, screen in new.items():
        if sid not in old:
            if sid in by_id:
                raise ValueError(f'New template conflicts with existing screen {sid}')
            screens.append(screen)
            continue
        if old[sid] == screen or sid not in by_id:
            continue
        current = by_id[sid]
        previously = {c['id']: c for c in old[sid]['components']}
        generated = {c['id']: c for c in screen['components']}
        current['components'] = [c for c in current['components'] if c['id'] not in previously or c['id'] in generated]
        components = {c['id']: c for c in current['components']}
        for cid, comp in generated.items():
            if cid not in previously and cid not in components:
                current['components'].append(comp)
            elif cid in previously and cid in components:
                for key in ('action', 'props'):
                    if comp.get(key) != previously[cid].get(key):
                        if key == 'action':
                            components[cid][key] = comp.get(key)
                        else:
                            for prop, value in comp.get(key, {}).items():
                                if value != previously[cid].get(key, {}).get(prop):
                                    components[cid].setdefault(key, {})[prop] = value
        current['feature_ids'] += [i for i in screen['feature_ids'] if i not in current['feature_ids']]
    spec['screens'] = screens
    if old_nav['initial_screen_id'] != new_nav['initial_screen_id']:
        spec['navigation']['initial_screen_id'] = new_nav['initial_screen_id']
    spec['navigation']['tabs'] += [i for i in new_nav['tabs'] if i not in old_nav['tabs'] and i not in spec['navigation']['tabs']]


def change_candidate(before, edits, catalog):
    spec = deepcopy(before)
    if any(e.op.endswith('_feature') for e in edits):
        features = _feature_edits(deepcopy(spec['features']), edits, catalog, spec['meta']['platforms'])
        _sync_templates(spec, features)
        spec['features'] = features
    for e in edits:
        screens = {s['id']: s for s in spec['screens']}
        if e.op == 'add_screen':
            parent = screens.get(e.screen_id or spec['navigation']['initial_screen_id'])
            if e.target in screens or parent is None or not e.title:
                raise ValueError('A new screen needs a unique ID, title and existing parent')
            spec['screens'].append(dict(id=e.target, title=e.title, template='generic', feature_ids=[], components=[
                dict(id=f'{e.target}_back', type='PrimaryButton', props={'label': '‹'}, action={'type': 'back'})]))
            parent['components'].append(dict(id=f'{e.target}_link', type='PrimaryButton', props={'label': e.title},
                                             action={'type': 'navigate', 'screen_id': e.target}))
        elif e.op == 'remove_screen':
            if e.target not in screens or len(screens) == 1:
                raise ValueError('Choose an existing screen and keep at least one screen')
            spec['screens'].remove(screens[e.target])
        elif e.op == 'move_component':
            source = next(((s, c) for s in screens.values() for c in s['components'] if c['id'] == e.target), None)
            if source is None or e.screen_id not in screens:
                raise ValueError('Choose an existing component and destination screen')
            source[0]['components'].remove(source[1])
            screens[e.screen_id]['components'].insert(e.position, source[1])
    ids = {s['id'] for s in spec['screens']}
    features = {f['id'] for f in spec['features']}
    nav = spec['navigation']
    if nav['initial_screen_id'] not in ids:
        nav['initial_screen_id'] = spec['screens'][0]['id']
    nav['tabs'] = [i for i in nav['tabs'] if i in ids]
    for s in spec['screens']:
        s['feature_ids'] = [i for i in s['feature_ids'] if i in features]
        for c in s['components']:
            action = c.get('action') or {}
            if action.get('screen_id') and action['screen_id'] not in ids:
                c['action'] = None
            if action.get('then_screen_id') and action['then_screen_id'] not in ids:
                action['then_screen_id'] = None
    result = AppSpec.model_validate(spec).model_dump(mode='json')
    if result == before:
        raise ValueError('This request leaves the current prototype unchanged.')
    return result
