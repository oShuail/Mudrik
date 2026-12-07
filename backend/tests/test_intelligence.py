"""Phase 5 policy and API boundaries. Scripted extraction isolates wiring from LLM accuracy."""
from io import BytesIO

import pytest
from PIL import Image
from fastapi.testclient import TestClient

import backend.main as main
from backend.tests.test_spec_builder import GOLD, ScriptedLLM, oracle_draft

client = TestClient(main.app)


@pytest.mark.parametrize('scenario', GOLD, ids=lambda s: s['id'])
def test_round_cap(monkeypatch, scenario):
    draft = oracle_draft(scenario)
    if scenario['brief_type'] == 'vague':
        draft['features'] = []
    monkeypatch.setattr(main, 'llm_factory', lambda: ScriptedLLM(draft))
    sid = client.post('/sessions/intake', json={'studio': 'test-studio'}).json()['id']
    for turn in range(3):
        text = scenario['messages'][min(turn, len(scenario['messages']) - 1)]
        body = client.post(f'/sessions/{sid}/messages', json={'text': text}).json()
        if body['spec']:
            assert body['version'] == 1 and body['state'] == 'editing'
            if scenario['brief_type'] == 'vague':
                assert turn == 1 and body['spec']['assumptions']
            return
        assert body['route'] in ('clarification', 'discovery')
    pytest.fail('Two clarification rounds exhausted without a prototype')


def test_confirm_cancel_and_stale_reference(monkeypatch):
    monkeypatch.setattr('ml.inference.reference_theme.detect', lambda path: [
        {'label':'TabBar','confidence':0.8,'bbox_xyxy':[0,0,10,10]}])
    buf = BytesIO()
    Image.new('RGB',(80,100),'#202020').save(buf,format='PNG')
    sid = client.post('/sessions').json()['id']
    path = f'/sessions/{sid}/references'
    files = [('files', ('screen.png',buf.getvalue(),'image/png'))]*3
    for action in ('cancel','confirm'):
        r = client.post(path,data={'expected_version':1},files=files).json()
        assert r['version'] == 1 and r['spec']['theme']['mode'] == 'light'
        assert len(r['pending']['details']['detections']) == 3
        decision = {'expected_version':1,'proposal_id':r['pending']['id']}
        result = client.post(path+'/'+action,json=decision).json()
        assert result['pending'] is None
        assert client.post(path+'/confirm',json=decision).status_code == 409
    assert result['version'] == 2 and result['spec']['theme']['nav'] == 'top_tabs'
    assert result['spec']['theme']['background'] == '#202020'


def test_real_screenshot_upload_with_trained_detector():
    """Optional model acceptance run against three VINS screenshot panels shipped by the team."""
    pytest.importorskip('ultralytics')
    from backend.repository import ROOT
    with Image.open(ROOT / 'mudrik_data/ui/figures/vins_visual_check.png') as sheet:
        files = []
        for x in (315, 614, 914):
            image = sheet.crop((x, 51, x+278, 546))
            stream = BytesIO()
            image.save(stream, format='PNG')
            files.append(('files', ('vins.png', stream.getvalue(), 'image/png')))
    before = client.post('/sessions').json()
    path = f"/sessions/{before['id']}/references"
    result = client.post(path, data={'expected_version':1}, files=files)
    assert result.status_code == 200, result.text
    staged = result.json()
    details = staged['pending']['details']
    assert not details['warnings']
    assert all(d['components'] for d in details['detections'])
    assert details['theme']['mode'] == 'light'
    assert staged['spec']['theme'] == before['spec']['theme']
    result = client.post(path+'/confirm',json={'proposal_id':staged['pending']['id'],'expected_version':1}).json()
    assert result['version'] == 2 and result['spec']['theme'] == details['theme'] != before['spec']['theme']


def test_scope_impact_preserves_version_until_decision(monkeypatch):
    monkeypatch.setattr('backend.orchestrator.predict_change',
                        lambda text: dict(label='feature', confidence=.9, model_version='test'))
    monkeypatch.setattr(main, 'llm_factory', lambda: ScriptedLLM({'edits':[{'op':'add_feature','target':'reorder'}]}))
    sid = client.post('/sessions').json()['id']
    base = f'/sessions/{sid}'
    response = client.post(base+'/messages',json={'text':'Add reorder','selected_component_id':'c_prod_add'}).json()
    assert response['version'] == 1 and response['route'] == 'impact_pending'
    card = response['pending']['details']
    assert 'reorder' in card['added_features'] and card['effort_change']['hours_min'] > 0
    decision = dict(expected_version=1, proposal_id=response['pending']['id'])
    options = client.post(base+'/impact/options',json=decision)
    assert options.status_code == 200 and options.json()['original']
    assert client.post(base+'/references/confirm',json=decision).status_code == 409
    changed = client.post(base+'/impact/confirm',json=decision).json()
    assert changed['version'] == 2 and changed['pending'] is None
    assert changed['spec']['screens'][0] == response['spec']['screens'][0]
    assert client.post(base+'/impact/confirm',json=decision).status_code == 409


def test_diff_guard_catches_structure_and_estimate_changes():
    from copy import deepcopy
    from backend.repository import load_fixture_spec
    from backend.rules.diff_guard import needs_impact
    before = load_fixture_spec().model_dump(mode='json')
    candidate = deepcopy(before)
    candidate['screens'][0]['components'][0]['props']['label'] = 'New label'
    assert not needs_impact(before, candidate, {}, {})
    assert needs_impact(before, candidate, {'hours_max': 20}, {'hours_max': 30})
    candidate['screens'][0]['components'].reverse()
    assert needs_impact(before, candidate, {}, {})


def test_slot_policy_distinguishes_unknown_from_explicit_guest_and_no_payment():
    from backend.services.slots import check_slots
    from backend.services.spec_builder import load_catalog
    spec = {'features': [{'catalog_id': 'checkout_delivery'}, {'catalog_id': 'product_options'},
                         {'catalog_id': 'booking_calendar'}],
            'intake_answers': {'login': 'guest', 'payments': 'none'}}
    result = check_slots(spec, 0, catalog=load_catalog())
    assert len(result['questions']) == 3 and not result['discovery']
    assert {'booking','delivery'} <= set(result['missing'])
    assert not {'login','payments','payment_methods'} & set(result['missing'])
    assert check_slots(spec, 0, text="I don't know", catalog=load_catalog())['discovery']
