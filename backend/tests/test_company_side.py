"""6.1 / 6.2 / 6.3 acceptance on the real stores: lock on submit, withdraw, studio review with pinned
comments, accounts and roles, tenant isolation, onboarding, export, and data surviving a restart."""
import pytest
from fastapi.testclient import TestClient

from backend import main
from backend.main import app, repo
from backend.repository import SqlRepository
from backend.services.auth import AuthError
from backend.services.proposals import SubmissionStore
from backend.tests.test_accounts_data import REVIEWER_EMAIL, STUDIO_EMAIL, STUDIO_PASSWORD, TEST_STUDIO

client = TestClient(app)


def login(email, password=STUDIO_PASSWORD):
    r = client.post('/auth/login', json={'email': email, 'password': password})
    assert r.status_code == 200, r.text
    return {'Authorization': f"Bearer {r.json()['token']}"}


@pytest.fixture()
def token():
    return login(STUDIO_EMAIL)


def new_session(headers=None):
    body = client.post('/sessions', headers=headers or {}).json() if headers else client.post('/sessions').json()
    return body['id'], body['spec']['spec_version']


def send(sid, version, reviewed=True, headers=None):
    kw = {'headers': headers} if headers else {}
    return client.post(f'/sessions/{sid}/submit', json={'expected_version': version, 'reviewed': reviewed}, **kw)


def other_client():
    r = client.post('/auth/signup', json={'email': f'other{len(repo._sessions)}{id(object())}@test.sa',
                                          'password': 'other-pass-1'})
    assert r.status_code == 201, r.text
    return {'Authorization': f"Bearer {r.json()['token']}"}


# ---- accounts ------------------------------------------------------------------------------------
def test_signup_rules():
    assert client.post('/auth/signup', json={'email': 'x@y.sa', 'password': 'short'}).status_code == 422
    assert client.post('/auth/signup', json={'email': 'not-an-email', 'password': 'long-enough-1'}).status_code == 422
    assert client.post('/auth/signup', json={'email': 'client@test.sa', 'password': 'long-enough-1'}).status_code == 422
    assert client.post('/auth/login', json={'email': STUDIO_EMAIL, 'password': 'wrong-pass'}).status_code == 401


def test_me_says_who_is_signed_in(token):
    assert client.get('/auth/me', headers=token).json()['role'] == 'admin'
    assert client.get('/auth/me').json()['role'] == 'client'


def test_roles_are_separated(token):
    assert client.get('/company/submissions').status_code == 403  # a client token
    assert client.get('/company/submissions', headers={'Authorization': ''}).status_code == 401
    assert client.get('/company/submissions', headers={'Authorization': 'Bearer forged.token'}).status_code == 401
    assert client.post('/sessions', headers=token).status_code == 403  # studios do not make projects
    reviewer = login(REVIEWER_EMAIL)
    csv = b'id,name,category,platforms,effort_hours_min,effort_hours_max,status\nx,X,ordering,"[""ios""]",1,2,supported\n'
    assert client.post('/company/catalog/import', files={'file': ('c.csv', csv, 'text/csv')}, headers=reviewer).status_code == 403
    assert client.get('/company/submissions', headers=reviewer).status_code == 200


def test_projects_belong_to_their_client():
    sid, v = new_session()
    stranger = other_client()
    for method, path in [('GET', f'/sessions/{sid}'), ('GET', f'/sessions/{sid}/scope'), ('GET', f'/sessions/{sid}/versions')]:
        assert client.request(method, path, headers=stranger).status_code == 404
    assert send(sid, v, headers=stranger).status_code == 404
    assert sid in [p['id'] for p in client.get('/me/sessions').json()]
    assert sid not in [p['id'] for p in client.get('/me/sessions', headers=stranger).json()]


def test_studios_and_intake():
    studios = client.get('/studios', headers={'Authorization': ''}).json()
    assert {'slug': TEST_STUDIO, 'name': 'Test Studio', 'sector': 'app_maker', 'summary': ''} in studios
    r = client.post('/sessions/intake', json={'studio': TEST_STUDIO})
    assert r.status_code == 201 and r.json()['state'] == 'intake' and r.json()['studio']['slug'] == TEST_STUDIO
    assert client.post('/sessions/intake', json={'studio': 'nobody'}).status_code == 404
    assert client.post('/sessions/intake', json={}).status_code == 422


def test_fixture_is_off_unless_enabled(monkeypatch):
    monkeypatch.delenv('MUDRIK_ENABLE_FIXTURE')
    assert client.post('/sessions').status_code == 404


def test_tokens_from_another_secret_are_rejected():
    a, b = main.Accounts(main.engine, secret='one'), main.Accounts(main.engine, secret='two')
    token, _ = a.login(STUDIO_EMAIL, STUDIO_PASSWORD)
    with pytest.raises(AuthError):
        b.verify(f'Bearer {token}')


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
    component = r.json()['session']['spec']['screens'][0]['components'][0]['id']
    patch = [{'op': 'replace', 'path': '/props/label', 'value': 'x'}]
    assert client.post(f'/sessions/{sid}/messages', json={'text': 'make it red'}).status_code == 409
    assert client.post(f'/sessions/{sid}/patch', json={'selected_component_id': component, 'patch': patch,
                                                     'expected_version': v}).status_code == 409
    assert client.post(f'/sessions/{sid}/undo', json={'expected_version': v}).status_code == 409
    assert client.post(f'/sessions/{sid}/versions/1/restore', json={'expected_version': v}).status_code == 409
    assert send(sid, v).status_code == 409
    assert len(repo.list_versions(sid)) == v


def test_stale_version_cannot_be_sent():
    sid, v = new_session()
    assert send(sid, v + 1).status_code == 409


def test_withdraw_before_review_reopens_editing(token):
    sid, v = new_session()
    send(sid, v)
    r = client.post(f'/sessions/{sid}/withdraw', json={'expected_version': v})
    assert r.status_code == 200 and r.json()['session']['state'] == 'editing'
    assert r.json()['submission']['status'] == 'withdrawn'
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
    assert detail['scope']['estimate']['source'] == 'studio catalog and rates'

    assert client.post(f"/company/submissions/{sub['id']}/decision", json={'decision': 'request_changes'}, headers=token).status_code == 422
    bad = {'decision': 'request_changes', 'comments': [{'target_type': 'feature', 'target_id': 'nope', 'text': 'x'}]}
    assert client.post(f"/company/submissions/{sub['id']}/decision", json=bad, headers=token).status_code == 422

    body = {'decision': 'request_changes', 'comments': [
        {'target_type': 'feature', 'target_id': feature, 'text': 'Drop this for phase 1'},
        {'target_type': 'screen', 'target_id': screen, 'text': 'Show prices here'}],
        'estimate_override': {'sar_min': 30000, 'sar_max': 45000, 'reason': 'Branch sync is harder'}}
    r = client.post(f"/company/submissions/{sub['id']}/decision", json=body, headers=token)
    assert r.status_code == 200, r.text
    assert r.json()['estimate_overrides'][0]['original']['sar_max'] == detail['scope']['estimate']['sar_max']

    mine = client.get(f'/sessions/{sid}/submission').json()
    assert mine['status'] == 'changes_requested' and [c['target_id'] for c in mine['comments']] == [feature, screen]
    assert 'estimate_overrides' not in mine
    assert client.post(f'/sessions/{sid}/reopen', json={'expected_version': v}).json()['state'] == 'editing'
    assert send(sid, v).status_code == 200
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
    row = next(r for r in client.get('/company/submissions?sector=app_maker', headers=token).json() if r['session_id'] == sid)
    assert {'budget_fit', 'risk_flags', 'days_waiting', 'estimate', 'status'} <= row.keys()
    assert client.get('/company/submissions?sector=real_estate', headers=token).json() == []


def test_another_studio_cannot_see_the_submission():
    sid, v = new_session()
    sub = send(sid, v).json()['submission']
    main.companies.create_company('Rival Studio', 'rival-studio')
    main.accounts.create_user('admin@rival.sa', 'rival-pass-1', 'admin', company_id='rival-studio')
    h = login('admin@rival.sa', 'rival-pass-1')
    assert client.get(f"/company/submissions/{sub['id']}", headers=h).status_code == 404
    assert client.post(f"/company/submissions/{sub['id']}/decision", json={'decision': 'approve'}, headers=h).status_code == 404
    assert client.get('/company/submissions', headers=h).json() == []


# ---- persistence: a restart loses nothing -------------------------------------------------------
def test_projects_and_submissions_survive_a_restart(token):
    sid, v = new_session()
    spec = repo.latest_spec(sid).model_dump(mode='json')
    spec['screens'][0]['components'][0]['props']['label'] = 'Persisted'
    repo.append_version(sid, spec, 'label', 'cosmetic', v)
    sub = send(sid, v + 1).json()['submission']
    fresh = SqlRepository(main.engine)  # a new process: empty cache, same database
    s = fresh.get(sid)
    assert s['state'].value == 'submitted' and len(s['versions']) == v + 1
    assert s['versions'][-1]['spec'].screens[0].components[0].props['label'] == 'Persisted'
    again = SubmissionStore(fresh, main.companies, main.engine)
    assert again.get(TEST_STUDIO, sub['id'])['version'] == v + 1


# ---- onboarding and export ------------------------------------------------------------------------
CSV_HEAD = 'id,name,category,description,platforms,effort_hours_min,effort_hours_max,requires,variant_group,status,notes\n'


def test_new_studio_starts_from_the_labelled_sample(token):
    profile = client.get('/company/profile', headers=token).json()
    assert profile['catalog_count'] > 50 and profile['catalog_source'].startswith('Sample catalog')
    assert profile['rates'] and all(p['demo_data'] for p in profile['past_projects'])


def test_onboarding_edits_are_saved():
    main.companies.create_company('Setup Studio', 'setup-studio')
    main.accounts.create_user('admin@setup.sa', 'setup-pass-1', 'admin', company_id='setup-studio')
    h = login('admin@setup.sa', 'setup-pass-1')
    bad = CSV_HEAD + 'menu,Menu,ordering,,"[""ios""]",10,5,[],,supported,\n'
    r = client.post('/company/catalog/import', files={'file': ('c.csv', bad, 'text/csv')}, headers=h)
    assert r.status_code == 422 and 'Row 2' in r.json()['detail']['errors'][0]
    good = (CSV_HEAD + 'menu,Menu,ordering,,"[""ios""]",5,10,[],,supported,\n'
                       'cart,Cart,ordering,,"[""ios""]",5,9,"[""menu""]",,supported,\n')
    r = client.post('/company/catalog/import', files={'file': ('mine.csv', good.encode('utf-8-sig'), 'text/csv')}, headers=h)
    assert r.status_code == 200 and r.json()['imported'] == 2
    assert client.post('/company/rates', json={'rates': [{'role': 'dev', 'hourly_rate_sar': 150}]}, headers=h).status_code == 200
    assert client.post('/company/rates', json={'rates': []}, headers=h).status_code == 422
    p = client.post('/company/profile', json={'minimum_project_sar': 15000}, headers=h).json()
    assert p['minimum_project_sar'] == 15000 and p['demo_data'] is False
    first = client.get('/company/profile', headers=h).json()['past_projects'][0]['id']
    assert client.delete(f'/company/past-projects/{first}', headers=h).status_code == 204
    new = {'id': 'real-1', 'title': 'Our bakery app', 'category': 'ordering', 'features': ['menu'],
           'platforms': ['ios'], 'actual_hours': 220}
    assert client.post('/company/past-projects', json=new, headers=h).status_code == 201
    prof = client.get('/company/profile', headers=h).json()
    assert prof['catalog_count'] == 2 and prof['rates'] == [{'role': 'dev', 'hourly_rate_sar': 150.0}]
    assert prof['past_projects'][-1]['id'] == 'real-1' and prof['past_projects'][-1]['demo_data'] is False
    assert first not in [x['id'] for x in prof['past_projects']]


def test_export_json_for_client_and_studio(token):
    sid, v = new_session()
    assert client.get(f'/sessions/{sid}/submission/export.json').status_code == 409
    sub = send(sid, v).json()['submission']
    mine = client.get(f'/sessions/{sid}/submission/export.json')
    assert mine.status_code == 200 and 'attachment' in mine.headers['content-disposition']
    assert mine.json()['spec']['spec_version'] == v and 'estimate_overrides' not in mine.json()
    theirs = client.get(f"/company/submissions/{sub['id']}/export.json", headers=token).json()
    assert theirs['format'] == 'mudrik.proposal/v1' and 'estimate_overrides' in theirs
