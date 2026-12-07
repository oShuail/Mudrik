from __future__ import annotations

import json
from typing import Callable

from backend.rules.change_router import route_change
from backend.rules.diff_guard import needs_impact
from backend.rules.impact import build_impact, estimate_scope, scope_report
from backend.services.scope_change import change_candidate, extract_edits
from backend.services.slots import check_slots
from ml.inference.style import style_directions
from ml.inference.recommender import recommend
from ml.inference.requirements import predict_requirement

from backend.api_models import MessageView
from backend.repository import Repository, VersionConflict
from backend.schemas import MessageIn
from backend.services.llm import LLMError, LLMNotConfigured, LLMService, get_llm
from backend.services.spec_builder import CATALOG_CSV, SpecBuildError, assemble, extract_draft, load_catalog
from backend.services.patch import EDITABLE_PROPS, PatchRejected, apply_edit, change_type, find_component, summarize
from backend.state_machine import LOCKED, State


def _catalog(repo, sid):
    """The catalog of the studio this project is for (the API sets ``repo.catalog_for``); the sample
    catalog in data/demo_company only when no studio is attached (unit tests)."""
    provider = getattr(repo, 'catalog_for', None)
    return provider(sid) if provider else load_catalog()


def view(repo: Repository, sid: str, reply: str, route: str) -> MessageView:
    session = repo.get(sid)
    latest = session['versions'][-1] if session['versions'] else None
    return MessageView(id=sid, state=session['state'].value, spec=latest['spec'] if latest else None,
                       version=latest['version'] if latest else None, mode=session['mode'],
                       reply=reply, route=route, pending=session.get('pending'))


def handle_message(repo: Repository, sid: str, message: MessageIn,
                   llm_factory: Callable[[], LLMService] = get_llm) -> MessageView:
    session = repo.get(sid)
    state: State = session['state']
    if state in LOCKED:
        raise VersionConflict(f'Session is {state.value}; it cannot be edited until the company responds')
    if state == State.IMPACT:
        raise VersionConflict('Confirm or cancel the pending proposal before another edit.')
    repo.add_message(sid, 'client', message.text, message.selected_component_id)

    if state in (State.INTAKE, State.CLARIFYING):
        return _intake(repo, sid, message, llm_factory)
    if state == State.EDITING:
        return _classify_and_route(repo, sid, message, llm_factory)
    if state == State.DIAGNOSING:
        return _diagnose(repo, sid, message)
    return _reply(repo, sid, f'Edits are unavailable while the session is {state.value}.', 'unrouted')


def _intake(repo, sid, message, llm_factory):
    messages = repo.get(sid)['messages']
    rounds = [m for m in messages if m.get('route') in ('clarification', 'discovery')]
    history = [{'role': m['role'], 'text': m['text']} for m in messages
               if m['role'] == 'client' or m in rounds]
    catalog = _catalog(repo, sid)
    try:
        llm = llm_factory()
        try:
            tag = predict_requirement(message.text)
        except (NotImplementedError, FileNotFoundError, ImportError):
            tag = None
        if tag:
            history.insert(0, {'role': 'system', 'text': 'Requirement classifier tagged the latest turn: ' + tag['label']})
        draft = extract_draft(history, catalog, llm)
        policy = check_slots(draft.model_dump(), len(rounds), catalog=catalog, text=message.text,
                             asked={key for m in rounds for key in m['question_keys']},
                             discovery_started=any(m['route'] == 'discovery' for m in rounds))
        if policy['questions']:
            if repo.get(sid)['state'] == State.INTAKE:
                repo.set_state(sid, State.CLARIFYING)
            route = 'discovery' if policy['discovery'] else 'clarification'
            text = ' '.join(policy['questions'])
            if route == 'discovery':
                known = [f.catalog_id for f in draft.features if f.catalog_id]
                try:
                    suggestions = recommend(draft.category, known)
                except (NotImplementedError, ImportError, FileNotFoundError):
                    # A catalog example is a conversation prompt, not a recommender prediction.
                    projects = json.loads((CATALOG_CSV.parent / 'past_projects.json').read_text(encoding='utf-8'))
                    example = next((project for project in projects if project['category'] == draft.category), None)
                    suggestions = [] if example is None else [
                        {'catalog_id': cid, 'reason': 'example from demo project ' + example['id']}
                        for cid in example['features'] if cid not in known][:3]
                names = {r['id']: r['name'] for r in catalog}
                offered = [f"{names[r['catalog_id']]} ({r['reason']})" for r in suggestions if r['catalog_id'] in names]
                if offered:
                    text += ' Suggested options: ' + ', '.join(offered)
            repo.add_message(sid, 'assistant', text, route=route, question_keys=policy['question_keys'])
            return view(repo, sid, text, route)
        spec = assemble(draft, catalog)
        spec['assumptions'].extend(policy['assumptions'])
    except LLMNotConfigured as exc:
        return _reply(repo, sid, f'Chat-to-spec needs an LLM: {exc}. Your message was saved.', 'not_configured')
    except (SpecBuildError, ValueError) as exc:
        return _reply(repo, sid, f"Could not build the prototype: {exc}", 'rejected')
    repo.set_state(sid, State.GENERATING)
    repo.append_version(sid, spec, 'First prototype from chat', 'initial', None, created_by='system',
                        require_editable=False)
    repo.set_state(sid, State.EDITING)
    review = sum(1 for f in spec['features'] if f['status'] == 'needs_review')
    questions = len(spec['open_questions'])
    return _reply(repo, sid, f"First prototype ready: {len(spec['features'])} features ({review} need company review), "
                  f"{len(spec['screens'])} screens, {questions} open questions.", 'generated')


def apply_component_patch(repo: Repository, sid: str, component_id: str, patch: list[dict],
                          expected_version: int, summary: str | None = None) -> dict:
    """Validate a component patch and append it as a new version (3.4). Raises PatchRejected,
    VersionConflict or UnknownSession; the previous version stays on any failure."""
    session = repo.get(sid)
    if not session['versions']:
        raise VersionConflict('This session has no prototype yet')
    latest = session['versions'][-1]
    if latest['version'] != expected_version:
        raise VersionConflict(f"Expected version {expected_version} but latest is {latest['version']}")
    candidate = apply_edit(latest['spec'], patch, component_id)
    before = latest['spec'].model_dump(mode='json')
    catalog = _catalog(repo, sid)
    estimates = dict(before=estimate_scope(before, catalog), after=estimate_scope(candidate, catalog))
    if needs_impact(before, candidate, estimates['before'], estimates['after']):
        return repo.stage(sid, 'impact', candidate, build_impact(before, candidate, estimates), expected_version)
    kind = change_type(latest['spec'], candidate, component_id)
    return repo.append_version(sid, candidate, summary or summarize(patch, component_id), kind, expected_version)


def _component_edit(repo: Repository, sid: str, message: MessageIn, llm_factory: Callable[[], LLMService], prediction=None) -> MessageView:
    """Select-to-edit: the LLM writes a patch for the selected component only (3.4)."""
    spec = repo.latest_spec(sid)
    try:
        i, j = find_component(spec.model_dump(mode='json'), message.selected_component_id)
    except PatchRejected as exc:
        return _reply(repo, sid, str(exc), 'rejected')
    component = spec.model_dump(mode='json')['screens'][i]['components'][j]
    try:
        llm = llm_factory()
        patch = llm.patch(component, message.text, EDITABLE_PROPS.get(component['type'], []))
    except LLMNotConfigured as exc:
        return _reply(repo, sid, f'Natural-language edits need an LLM: {exc}. Nothing was changed.', 'not_configured')
    except LLMError as exc:
        return _reply(repo, sid, f"Couldn't apply that ({exc}). Nothing was changed.", 'rejected')
    version = spec.spec_version
    try:
        apply_component_patch(repo, sid, message.selected_component_id, patch, version)
    except PatchRejected as first:
        # One repair attempt with the validation error (build spec section 7), then give up.
        try:
            patch = llm.patch(component, f'{message.text}\n\nYour previous patch was rejected: {first}',
                              EDITABLE_PROPS.get(component['type'], []))
            apply_component_patch(repo, sid, message.selected_component_id, patch, version)
        except (PatchRejected, LLMError) as second:
            return _reply(repo, sid, f"Couldn't apply that ({second}). Nothing was changed.", 'rejected')
    if repo.get(sid).get('pending'):
        return _reply(repo, sid, 'Review the impact before applying this change.', 'impact_pending')
    return _reply(repo, sid, 'Done. Press Undo to go back.', 'patch', prediction=prediction)


def predict_change(text: str) -> dict:
    """Trained change classifier (4.4). Imported lazily so the API starts without ML packages."""
    from ml.inference.change import predict_change as predict
    return predict(text)


DIAGNOSIS = ['Colors and typography', 'Layout and density', 'Navigation', 'Cancel']


def _diagnose(repo, sid, message):
    last = next((m for m in reversed(repo.get(sid)['messages']) if m['role'] == 'assistant'), {})
    if message.text == 'Cancel':
        repo.set_state(sid, State.EDITING)
        return _reply(repo, sid, 'Returned to editing.', 'cancelled')
    directions = last.get('directions', [])
    chosen = next((d for d in directions if d['title'] == message.text), None)
    if chosen:
        spec = repo.latest_spec(sid).model_dump(mode='json')
        candidate = {**spec, 'theme': {**spec['theme'], **chosen['theme']}}
        repo.stage(sid, 'style', candidate, {'theme': candidate['theme']}, spec['spec_version'])
        return _reply(repo, sid, 'Review the proposed style.', 'impact_pending')
    if message.text not in DIAGNOSIS:
        return _reply(repo, sid, 'Choose a direction or cancel.', 'diagnosis',
                      choices=[d['title'] for d in directions] + ['Cancel'] if directions else DIAGNOSIS,
                      directions=directions)
    try:
        directions = style_directions()
    except (NotImplementedError, FileNotFoundError, ImportError):
        repo.set_state(sid, State.EDITING)
        return _reply(repo, sid, 'The style clusters are unavailable. Upload reference screenshots to preview a theme.',
                      'style_unavailable')
    return _reply(repo, sid, 'Choose a style direction to preview.', 'directions',
                  choices=[d['title'] for d in directions] + ['Cancel'], directions=directions)


def _classify_and_route(repo, sid, message, llm_factory):
    try:
        prediction = predict_change(message.text)
        route = route_change(prediction)
    except (FileNotFoundError, ImportError, ValueError) as exc:
        if message.selected_component_id:
            # Existing select-to-edit works offline; the patch allowlist and independent guard still apply.
            return _component_edit(repo, sid, message, llm_factory)
        return _reply(repo, sid, f'The change classifier is not available ({exc}). Select a component for a small edit.',
                      'unrouted')
    label, confidence = prediction['label'], prediction['confidence']
    meta = f"[{label}, {confidence:.2f}, {prediction['model_version']}]"
    def reply(text, path, choices=()):
        return _reply(repo, sid, f'{text} {meta}', path, choices=choices, prediction=prediction)
    if route == 'clarify':
        return reply('Do you mean a visual edit, different text, a layout change, or a feature?', 'clarify')
    if route == 'patch':
        if message.selected_component_id:
            return _component_edit(repo, sid, message, llm_factory, prediction)
        return reply('Select the component in edit mode, then describe the change.', 'select_component')
    if route == 'diagnosis':
        repo.set_state(sid, State.DIAGNOSING)
        return reply('Which part of the prototype would you like to change?', 'diagnosis', DIAGNOSIS)
    before = repo.latest_spec(sid).model_dump(mode='json')
    catalog = _catalog(repo, sid)
    if route == 'answer':
        report = scope_report(before, catalog)
        est = report['estimate']
        return reply(f"The priced scope covers {len(before['screens'])} screens and "
                     f"{est['hours_min']:g}–{est['hours_max']:g} hours, SAR {est['sar_min']:,.0f}–{est['sar_max']:,.0f} "
                     f"at demo catalog rates. Budget: {report['budget_fit'].replace('_', ' ')}. "
                     f"Unpriced requests: {', '.join(est['unpriced']) or 'none'}.", 'answer')
    try:
        edits = extract_edits(message.text, before, catalog, llm_factory())
        candidate = change_candidate(before, edits, catalog)
    except LLMNotConfigured as exc:
        return reply(f'This change needs an LLM to draft the impact preview: {exc}', 'not_configured')
    except (LLMError, ValueError) as exc:
        return reply(f'Could not prepare this change: {exc}', 'rejected')
    estimates = dict(before=estimate_scope(before, catalog), after=estimate_scope(candidate, catalog))
    card = build_impact(before, candidate, estimates)
    card['feasibility'] = scope_report(candidate, catalog)['feasibility']
    repo.stage(sid, 'impact', candidate, card, before['spec_version'])
    return reply('Review the changes and their estimated impact.', 'impact_pending')


def _reply(repo, sid, text, route, choices=(), **metadata):
    repo.add_message(sid, 'assistant', text, route=route, **metadata)
    result = view(repo, sid, text, route)
    result.choices = list(choices)
    return result
