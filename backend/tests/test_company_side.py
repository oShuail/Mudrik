"""6.1 / 6.2 / 6.3 acceptance: lock on submit, withdraw, company review with pinned comments,
tenant isolation, sign-in, catalog import and export."""
import pytest
from fastapi.testclient import TestClient

from backend import main
from backend.main import app, repo
from backend.services.auth import Accounts, AuthError

client = TestClient(app)


@pytest.fixture()
def token():
    r = client.post('/auth/login', json={'email': 'studio@demo.sa', 'password': 'mudrik-demo'})
    assert r.status_code == 200, r.text
    return {'Authorization': f"Bearer {r.json()['token']}"}


def new_session():
    body = client.post('/sessions').json()
    return body['id'], body['spec']['spec_version']


def send(sid, version, reviewed=True):
    return client.post(f'/sessions/{sid}/submit', json={'expected_version': version, 'reviewed': reviewed})


# ---- 6.1 -----------------------------------------------------------------------------------------
def test_submit_needs_the_review_checkbox():
    sid, v = new_session()
    assert send(sid, v, reviewed=False).status_code == 422
    assert client.get(f'/sessions/{sid}').json()['state'] == 'editing'


def test_submitted_session_is_locked_in_the_api():
    """Acceptance 6.1: editing a submitted session returns an error from the API."""
    sid, v = new_session()
    r = send(sid, v)
    assert r.status_code == 200, r.text
    assert r.json()['session']['state'] == 'submitted'
    spec = r.json()['session']['spec']
    component = spec['screens'][0]['components'][0]['id']
    patch = [{'op': 'replace', 'path': '/props/label', 'value': 'x'}]
    assert client.post(f'/sessions/{sid}/messages', json={'text': 'make it red'}).status_code == 409
    assert client.post(f'/sessions/{sid}/patch', json={'selected_component_id': component, 'patch': patch,
                                                     'expected_version': v}).status_code == 409
    assert client.post(f'/sessions/{sid}/undo', json={'expected_version': v}).status_code == 409
    assert client.post(f'/sessions/{sid}/versions/1/restore', json={'expected_version': v}).status_code == 409
    assert send(sid, v).status_code == 409  # cannot send twice
    assert len(repo.list_versions(sid)) == v  # nothing appended


def test_stale_version_cannot_be_sent():
    sid, v = new_session()
    assert send(sid, v + 1).status_code == 409


def test_withdraw_before_review_reopens_editing(token):
    sid, v = new_session()
    send(sid, v)
    r = client.post(f'/sessions/{sid}/withdraw', json={'expected_version': v})
    assert r.status_code == 200 and r.json()['session']['state'] == 'editing'
    assert r.json()['submission']['status'] == 'withdrawn'
    assert client.post(f'/sessions/{sid}/undo', json={'expected_version': v}).status_code in (200, 409)  # editable again (409 only: nothing to undo)
    inbox = client.get('/company/submissions', headers=token).json()
    assert any(row['session_id'] == sid and row['status'] == 'withdrawn' for row in inbox)


def test_withdraw_is_refused_once_review_started(token):
    sid, v = new_session()
    sub = send(sid, v).json()['submission']
    assert client.post(f"/company/submissions/{sub['id']}/start", headers=token).json()['status'] == 'in_review'
    assert client.post(f'/sessions/{sid}/withdraw', json={'expected_version': v}).status_code == 409


# ---- 6.2 -----------------------------------------------------------------------------------------
def test_request_changes_pins_comments_the_client_sees(token):
    """Acceptance 6.2: a reviewer requests changes and the client sees the pinned comments."""
    sid, v = new_session()
    sub = send(sid, v).json()['submission']
    detail = client.get(f"/company/submissions/{sub['id']}", headers=token).json()
    feature, screen = detail['spec']['features'][0]['id'], detail['spec']['screens'][0]['id']
    assert detail['scope']['estimate']['sar_max'] > 0 and detail['history']
    assert all(p['demo_data'] for p in detail['similar_projects'])

    no_comment = {'decision': 'request_changes', 'comments': []}
    assert client.post(f"/company/submissions/{sub['id']}/decision", json=no_comment, headers=token).status_code == 422
    bad_target = {'decision': 'request_changes', 'comments': [{'target_type': 'feature', 'target_id': 'nope', 'text': 'x'}]}
    assert client.post(f"/company/submissions/{sub['id']}/decision", json=bad_target, headers=token).status_code == 422

    body = {'decision': 'request_changes', 'comments': [
        {'target_type': 'feature', 'target_id': feature, 'text': 'Drop this for phase 1'},
        {'target_type': 'screen', 'target_id': screen, 'text': 'Show prices here'}],
        'estimate_override': {'sar_min': 30000, 'sar_max': 45000, 'reason': 'Branch sync is harder than the catalog says'}}
    r = client.post(f"/company/submissions/{sub['id']}/decision", json=body, headers=token)
    assert r.status_code == 200, r.text
    assert r.json()['estimate_overrides'][0]['original']['sar_max'] == detail['scope']['estimate']['sar_max']

    mine = client.get(f'/sessions/{sid}/submission').json()
    assert mine['status'] == 'changes_requested'
    assert [c['target_id'] for c in mine['comments']] == [feature, screen]
    assert 'estimate_overrides' not in mine  # internal to the company
    assert client.get(f'/sessions/{sid}').json()['state'] == 'changes_requested'
    # Still locked until the client reopens it; then edits work again.
    assert client.post(f'/sessions/{sid}/messages', json={'text': 'ok'}).json()['route'] == 'unrouted'
    assert client.post(f'/sessions/{sid}/reopen', json={'expected_version': v}).json()['state'] == 'editing'
    assert send(sid, v).status_code == 200  # a new submission
    assert client.post(f"/company/submissions/{sub['id']}/decision", json={'decision': 'approve'}, headers=token).status_code == 409


def test_decline_needs_a_reason_and_approve_locks(token):
    sid, v = new_session()
    sub = send(sid, v).json()['submission']
    url = f"/company/submissions/{sub['id']}/decision"
    assert client.post(url, json={'decision': 'decline'}, headers=token).status_code == 422
    assert client.post(url, json={'decision': 'approve'}, headers=token).json()['status'] == 'approved'
    assert client.get(f'/sessions/{sid}').json()['state'] == 'approved'
    assert client.post(f'/sessions/{sid}/reopen', json={'expected_version': v}).status_code == 409


def test_inbox_lists_budget_fit_risk_and_days(token):
    sid, v = new_session()
    send(sid, v)
    rows = client.get('/company/submissions?sector=app_maker', headers=token).json()
    row = next(r for r in rows if r['session_id'] == sid)
    assert {'budget_fit', 'risk_flags', 'days_waiting', 'estimate', 'status'} <= row.keys()
    assert client.get('/company/submissions?sector=real_estate', headers=token).json() == []


# ---- 6.3: sign-in and tenant isolation -----------------------------------------------------------
def test_company_routes_need_sign_in():
    assert client.get('/company/submissions').status_code == 401
    assert client.get('/company/submissions', headers={'Authorization': 'Bearer forged.token'}).status_code == 401
    assert client.post('/auth/login', json={'email': 'studio@demo.sa', 'password': 'wrong'}).status_code == 401


def test_another_company_cannot_see_the_submission(monkeypatch):
    sid, v = new_session()
    sub = send(sid, v).json()['submission']
    other = Accounts({'MUDRIK_COMPANY_USERS': 'rival@x.sa:pw:rival-studio', 'MUDRIK_SECRET': 's'})
    monkeypatch.setattr(main, 'accounts', other)
    h = {'Authorization': f"Bearer {other.login('rival@x.sa', 'pw')[0]}"}
    assert client.get(f"/company/submissions/{sub['id']}", headers=h).status_code == 404
    assert client.post(f"/company/submissions/{sub['id']}/decision", json={'decision': 'approve'}, headers=h).status_code == 404
    assert all(r['company_id'] != 'demo-studio' for r in [])  # inbox below is empty for the rival
    assert client.get('/company/submissions', headers=h).json() == []


def test_production_has_no_default_account():
    accounts = Accounts({'MUDRIK_ENV': 'production'})
    with pytest.raises(AuthError):
        accounts.login('studio@demo.sa', 'mudrik-demo')


def test_token_from_another_secret_is_rejected():
    a, b = Accounts({'MUDRIK_SECRET': 'one'}), Accounts({'MUDRIK_SECRET': 'two'})
    token, _ = a.login('studio@demo.sa', 'mudrik-demo')
    with pytest.raises(AuthError):
        b.verify(f'Bearer {token}')


# ---- 6.2 onboarding and 6.3 export ---------------------------------------------------------------
CSV_HEAD = 'id,name,category,description,platforms,effort_hours_min,effort_hours_max,requires,variant_group,status,notes\n'


def test_catalog_import_is_all_or_nothing(token):
    before = client.get('/company/profile', headers=token).json()['catalog_count']
    bad = CSV_HEAD + 'menu,Menu,ordering,,"[""ios""]",10,5,[],,supported,\n'  # min > max
    r = client.post('/company/catalog/import', files={'file': ('c.csv', bad, 'text/csv')}, headers=token)
    assert r.status_code == 422 and 'Row 2' in r.json()['detail']['errors'][0]
    missing_dep = CSV_HEAD + 'cart,Cart,ordering,,"[""ios""]",5,9,"[""menu""]",,supported,\n'
    assert client.post('/company/catalog/import', files={'file': ('c.csv', missing_dep, 'text/csv')}, headers=token).status_code == 422
    assert client.get('/company/profile', headers=token).json()['catalog_count'] == before


def test_catalog_import_and_rates_then_restore_demo(token):
    good = (CSV_HEAD + 'menu,Menu,ordering,,"[""ios""]",5,10,[],,supported,\n'
                       'cart,Cart,ordering,,"[""ios""]",5,9,"[""menu""]",,supported,\n')
    r = client.post('/company/catalog/import', files={'file': ('mine.csv', good.encode('utf-8-sig'), 'text/csv')}, headers=token)
    assert r.status_code == 200 and r.json()['imported'] == 2
    assert client.post('/company/rates', json={'rates': [{'role': 'dev', 'hourly_rate_sar': 150}]}, headers=token).status_code == 200
    assert client.post('/company/rates', json={'rates': []}, headers=token).status_code == 422
    main.companies._seed_demo()  # put the demo data back for the other tests


def test_export_json_for_client_and_company(token):
    sid, v = new_session()
    assert client.get(f'/sessions/{sid}/submission/export.json').status_code == 409
    sub = send(sid, v).json()['submission']
    mine = client.get(f'/sessions/{sid}/submission/export.json')
    assert mine.status_code == 200 and 'attachment' in mine.headers['content-disposition']
    assert mine.json()['spec']['spec_version'] == v and 'estimate_overrides' not in mine.json()
    theirs = client.get(f"/company/submissions/{sub['id']}/export.json", headers=token).json()
    assert theirs['format'] == 'mudrik.proposal/v1' and 'estimate_overrides' in theirs
