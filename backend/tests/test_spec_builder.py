"""3.3: chat-to-spec pipeline with test doubles in place of a live LLM.

The oracle drafts below are built from each gold scenario's *expected* answer, so these tests check
everything after the LLM (validation, retry, catalog mapping, dependencies, needs_review, screens,
navigation). They are not evidence of LLM quality: the live run is scripts/chat_to_spec_gold.py.
"""
import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

import backend.main as main
from backend.schemas import AppSpec
from backend.services.llm import LLMError, LLMService
from backend.services.spec_builder import (DEFAULTS, ExtractionDraft, SpecBuildError, build_spec, draft_schema,
                                           load_catalog, render_prompt)

ROOT = Path(__file__).resolve().parents[2]
GOLD = json.loads((ROOT / 'data' / 'gold_scenarios.json').read_text(encoding='utf-8'))
CATALOG = load_catalog()
BY_ID = {r['id']: r for r in CATALOG}


class ScriptedLLM(LLMService):
    """Returns pre-written drafts in order; records what it was asked. Test-only."""
    name = 'scripted-test'

    def __init__(self, *responses):
        self.responses, self.requests = list(responses), []

    def extract(self, messages, schema):
        self.requests.append(messages)
        r = self.responses.pop(0)
        if isinstance(r, Exception):
            raise r
        return r

    def patch(self, component, instruction, allowed_props):
        raise NotImplementedError


def oracle_draft(s: dict) -> dict:
    langs = {'ar': ['ar'], 'en': ['en'], 'mixed': ['ar', 'en']}[s['language']]
    features = [{'phrase': cid, 'catalog_id': cid, 'priority': 'must' if cid in s['must_have_ids'] else 'should'}
                for cid in s['expected_feature_ids']]
    features += [{'phrase': u['title'], 'catalog_id': u['catalog_id'], 'priority': 'could'} for u in s['expected_unsupported']]
    return {'name': f"App {s['id']}", 'category': s['category'], 'purpose': s['messages'][0][:300],
            'platforms': s['platforms'] or [], 'languages': langs, 'budget_sar_max': s['budget_sar_max'],
            'deadline_weeks': s['deadline_weeks'], 'features': features}


@pytest.mark.parametrize('scenario', GOLD, ids=[s['id'] for s in GOLD])
def test_gold_scenario_builds_valid_spec(scenario):
    llm = ScriptedLLM(oracle_draft(scenario))
    spec = build_spec([{'role': 'client', 'text': t} for t in scenario['messages']], CATALOG, llm)
    AppSpec.model_validate(spec)
    by_catalog = {f['catalog_id']: f for f in spec['features'] if f['catalog_id']}
    for cid in scenario['expected_feature_ids']:
        assert cid in by_catalog, cid
        assert by_catalog[cid]['status'] == 'included'
        # every catalog dependency is present and linked
        for dep in BY_ID[cid]['requires']:
            if BY_ID[dep]['variant_group'] is None:
                assert f'f_{dep}' in by_catalog[cid]['requires']
    for cid in scenario['must_have_ids']:
        assert by_catalog[cid]['priority'] == 'must'
    for u in scenario['expected_unsupported']:
        match = [f for f in spec['features'] if f['status'] == 'needs_review' and
                 (f['catalog_id'] == u['catalog_id'] if u['catalog_id'] else f.get('title') == u['title'])]
        assert match, u
    assert spec['constraints']['budget_sar_max'] == scenario['budget_sar_max']
    assert spec['navigation']['initial_screen_id'] in {s['id'] for s in spec['screens']}
    if scenario['brief_type'] == 'clear':
        assert len(spec['screens']) >= 3
    assert any(a in (DEFAULTS['ar']['simulated'], DEFAULTS['en']['simulated']) for a in spec['assumptions'])


def test_dependencies_are_added_with_source_dependency():
    draft = {'name': 'X', 'category': 'ordering', 'purpose': 'p', 'features': [
        {'phrase': 'loyalty', 'catalog_id': 'loyalty_points_basic', 'priority': 'could'}]}
    spec = build_spec([{'role': 'client', 'text': 'x'}], CATALOG, ScriptedLLM(draft))
    feats = {f['catalog_id']: f for f in spec['features']}
    assert feats['loyalty_points_basic']['source'] == 'client'
    for dep in ('user_profile', 'order_history'):
        assert feats[dep]['source'] == 'dependency'
        assert feats[dep]['priority'] == 'could'  # as important as what needs it


def test_unknown_and_not_offered_features_need_review():
    draft = {'name': 'X', 'category': 'listings', 'purpose': 'p', 'features': [
        {'phrase': 'listings', 'catalog_id': 'listing_feed'},
        {'phrase': 'جولة ثلاثية الأبعاد', 'catalog_id': 'virtual_tour'},
        {'phrase': 'AR preview', 'catalog_id': None},
        {'phrase': 'made-up id', 'catalog_id': 'teleport_button'}]}
    spec = build_spec([{'role': 'client', 'text': 'x'}], CATALOG, ScriptedLLM(draft))
    review = [f for f in spec['features'] if f['status'] == 'needs_review']
    assert {f.get('catalog_id') for f in review} == {'virtual_tour', None}
    assert {f['title'] for f in review} >= {'AR preview', 'made-up id'}
    assert any('not offered' in a for a in spec['assumptions'])


def test_one_variant_per_group():
    draft = {'name': 'X', 'category': 'ordering', 'purpose': 'p', 'features': [
        {'phrase': 'menu', 'catalog_id': 'menu_catalog'}, {'phrase': 'cart', 'catalog_id': 'cart'},
        {'phrase': 'pickup', 'catalog_id': 'checkout_pickup'}, {'phrase': 'delivery', 'catalog_id': 'checkout_delivery'}]}
    spec = build_spec([{'role': 'client', 'text': 'x'}], CATALOG, ScriptedLLM(draft))
    ids = {f['catalog_id'] for f in spec['features']}
    assert 'checkout_pickup' in ids and 'checkout_delivery' not in ids
    assert any('Only one' in a for a in spec['assumptions'])


def test_missing_slots_become_assumptions_and_questions():
    draft = {'name': 'X', 'category': 'booking', 'purpose': 'p', 'features': []}
    spec = build_spec([{'role': 'client', 'text': 'ما أدري وش أبي'}], CATALOG, ScriptedLLM(draft))
    assert spec['meta']['platforms'] == ['ios', 'android']
    ar = DEFAULTS['ar']                      # no language stated: Arabic, so the added notes are Arabic too
    assert ar['platforms'] in spec['assumptions']
    assert {ar['budget'], ar['features']} <= set(spec['open_questions'])
    draft['languages'] = ['en']
    spec = build_spec([{'role': 'client', 'text': "I don't know what I want"}], CATALOG, ScriptedLLM(draft))
    assert 'Platforms not stated; assumed iOS and Android.' in spec['assumptions']
    assert {'What is the budget range?', 'Which features matter most to you?'} <= set(spec['open_questions'])


def test_retry_once_with_error_then_succeed():
    bad = {'name': 'X', 'category': 'food', 'purpose': 'p'}
    good = {'name': 'X', 'category': 'ordering', 'purpose': 'p', 'features': [{'phrase': 'm', 'catalog_id': 'menu_catalog'}]}
    llm = ScriptedLLM(bad, good)
    spec = build_spec([{'role': 'client', 'text': 'x'}], CATALOG, llm)
    assert spec['meta']['category'] == 'ordering'
    assert len(llm.requests) == 2
    assert 'previous JSON was invalid' in llm.requests[1][-1]['text'] and 'category' in llm.requests[1][-1]['text']


def test_gives_up_after_second_failure():
    llm = ScriptedLLM({'oops': 1}, LLMError('not JSON'))
    with pytest.raises(SpecBuildError):
        build_spec([{'role': 'client', 'text': 'x'}], CATALOG, llm)
    assert len(llm.requests) == 2


def test_prompt_contains_catalog_schema_and_injection_rule():
    prompt = render_prompt(CATALOG)
    assert '- menu_catalog (ordering)' in prompt
    assert json.dumps(draft_schema(), ensure_ascii=False) in prompt
    assert '{{CATALOG}}' not in prompt and '{{SCHEMA}}' not in prompt
    assert 'untrusted' in prompt


def test_draft_rejects_extra_keys():
    with pytest.raises(Exception):
        ExtractionDraft.model_validate({'name': 'X', 'category': 'ordering', 'purpose': 'p', 'html': '<b>'})


# ---- API: intake session -> first prototype -> editing ----------------------------------------
client = TestClient(main.app)


def test_intake_generates_first_version_and_moves_to_editing(monkeypatch):
    scenario = GOLD[0]
    monkeypatch.setattr(main, 'llm_factory', lambda: ScriptedLLM({**oracle_draft(scenario), 'users': ['customers']}))
    sid = client.post('/sessions/intake', json={'studio': 'test-studio'}).json()['id']
    body = client.post(f'/sessions/{sid}/messages', json={'text': scenario['messages'][0]}).json()
    assert body['route'] == 'generated' and body['state'] == 'editing' and body['version'] == 1
    assert body['mode'] == 'live'
    versions = client.get(f'/sessions/{sid}/versions').json()['versions']
    assert versions[0]['change_type'] == 'initial' and versions[0]['created_by'] == 'system'


def test_intake_failure_stays_in_intake(monkeypatch):
    monkeypatch.setattr(main, 'llm_factory', lambda: ScriptedLLM({'bad': 1}, {'bad': 2}))
    sid = client.post('/sessions/intake', json={'studio': 'test-studio'}).json()['id']
    body = client.post(f'/sessions/{sid}/messages', json={'text': 'ابي تطبيق'}).json()
    assert body['route'] == 'rejected' and body['state'] == 'intake' and body['spec'] is None


def test_intake_without_provider_is_explicit(monkeypatch):
    monkeypatch.delenv('MUDRIK_LLM_PROVIDER', raising=False)
    monkeypatch.setattr(main, 'llm_factory', main.get_llm)
    sid = client.post('/sessions/intake', json={'studio': 'test-studio'}).json()['id']
    body = client.post(f'/sessions/{sid}/messages', json={'text': 'ابي تطبيق'}).json()
    assert body['route'] == 'not_configured' and body['state'] == 'intake'
