"""The Mudrik platform side: companies apply with one sector, a Mudrik admin accepts or rejects them,
only accepted app makers take clients, and each company's AI context reaches the chat prompt."""
from fastapi.testclient import TestClient

from backend import main
from backend.main import app
from backend.services.company import context_text
from backend.services.spec_builder import studio_context_block
from backend.tests.test_accounts_data import STUDIO_EMAIL, STUDIO_PASSWORD, TEST_STUDIO

client = TestClient(app)
ADMIN_EMAIL, ADMIN_PASSWORD = 'omar@mudrik.sa', 'mudrik-admin-1'


def login(email, password):
    r = client.post('/auth/login', json={'email': email, 'password': password})
    assert r.status_code == 200, r.text
    return {'Authorization': f"Bearer {r.json()['token']}"}


def mudrik():
    if ADMIN_EMAIL not in {u['email'] for u in main.accounts.list_users(role='mudrik_admin')}:
        main.accounts.create_user(ADMIN_EMAIL, ADMIN_PASSWORD, 'mudrik_admin', 'Omar')
    return login(ADMIN_EMAIL, ADMIN_PASSWORD)


def apply(slug, sector='app_maker', email=None):
    return client.post('/companies/apply', headers={'Authorization': ''}, json={
        'company_name': f'{slug.title()} Co', 'slug': slug, 'sector': sector, 'admin_name': 'Owner',
        'admin_email': email or f'owner@{slug}.sa', 'password': 'company-pass-1', 'description': 'We build apps'})


def test_apply_is_pending_until_a_mudrik_admin_accepts():
    r = apply('cafe-builders')
    assert r.status_code == 201 and r.json()['user']['role'] == 'admin'
    assert r.json()['user']['studio_status'] == 'pending'
    owner = {'Authorization': f"Bearer {r.json()['token']}"}
    assert client.get('/company/profile', headers=owner).json()['status'] == 'pending'
    slugs = {s['slug'] for s in client.get('/studios', headers={'Authorization': ''}).json()}
    assert 'cafe-builders' not in slugs
    assert client.get('/studios/cafe-builders', headers={'Authorization': ''}).status_code == 404
    assert client.post('/sessions/intake', json={'studio': 'cafe-builders'}).status_code == 404

    h = mudrik()
    pending = client.get('/admin/companies?status=pending', headers=h).json()
    assert 'cafe-builders' in {c['id'] for c in pending}
    detail = client.get('/admin/companies/cafe-builders', headers=h).json()
    assert detail['application']['admin_email'] == 'owner@cafe-builders.sa' and detail['users'][0]['role'] == 'admin'
    assert client.post('/admin/companies/cafe-builders/decision', headers=h,
                       json={'decision': 'approve'}).json()['status'] == 'approved'
    assert 'cafe-builders' in {s['slug'] for s in client.get('/studios', headers={'Authorization': ''}).json()}
    assert client.post('/sessions/intake', json={'studio': 'cafe-builders'}).status_code == 201


def test_reject_needs_a_reason_and_hides_the_company():
    apply('no-thanks')
    h = mudrik()
    url = '/admin/companies/no-thanks/decision'
    assert client.post(url, headers=h, json={'decision': 'reject'}).status_code == 422
    out = client.post(url, headers=h, json={'decision': 'reject', 'reason': 'No commercial registration'}).json()
    assert out['status'] == 'rejected' and out['review']['reason'] == 'No commercial registration'
    owner = login('owner@no-thanks.sa', 'company-pass-1')
    assert client.get('/company/profile', headers=owner).json()['review']['reason'] == 'No commercial registration'
    assert 'no-thanks' not in {s['slug'] for s in client.get('/studios', headers={'Authorization': ''}).json()}


def test_one_sector_only_and_design_offices_can_apply():
    r = apply('homes-co', sector='real_estate')
    assert r.status_code == 201 and r.json()['user']['studio_status'] == 'pending'
    c = main.companies.get('homes-co')
    assert c['sector'] == 'real_estate' and c['sectors'] == ['real_estate'] and c['catalog'] == []
    assert c['settings'] == {'design_fee': None, 'services': ''}
    bad = client.post('/companies/apply', headers={'Authorization': ''}, json={
        'company_name': 'Both', 'slug': 'both-co', 'sector': ['app_maker', 'real_estate'], 'admin_name': 'x',
        'admin_email': 'x@both.sa', 'password': 'company-pass-1'})
    assert bad.status_code == 422


def test_apply_with_a_taken_email_leaves_no_company_behind():
    r = apply('dupe-co', email=STUDIO_EMAIL)
    assert r.status_code in (400, 409, 422)
    assert 'dupe-co' not in main.companies.ids()


def test_only_mudrik_admins_reach_the_dashboard():
    studio = login(STUDIO_EMAIL, STUDIO_PASSWORD)
    for h in (studio, {}):
        assert client.get('/admin/overview', headers=h).status_code in (401, 403)
    h = mudrik()
    overview = client.get('/admin/overview', headers=h).json()
    assert overview['companies']['approved'] >= 1 and 'clients' in overview
    added = client.post('/admin/admins', headers=h, json={'email': 'sara@mudrik.sa', 'name': 'Sara',
                                                          'password': 'mudrik-admin-2'})
    assert added.status_code == 201 and added.json()['role'] == 'mudrik_admin'
    assert 'sara@mudrik.sa' in {a['email'] for a in client.get('/admin/admins', headers=h).json()}
    me = client.get('/auth/me', headers=login('sara@mudrik.sa', 'mudrik-admin-2')).json()
    assert me['role'] == 'mudrik_admin' and me['company_id'] is None


def test_company_admin_edits_the_ai_context_and_mudrik_can_correct_it():
    owner = login(STUDIO_EMAIL, STUDIO_PASSWORD)
    ctx = {'summary': 'We build coffee shop ordering apps', 'can_do': ['Apple Pay', '  ', 'Loyalty points'],
           'cannot_do': ['Multi-seller marketplaces'], 'notes': 'Hosting is quoted separately'}
    saved = client.post('/company/context', headers=owner, json=ctx).json()
    assert saved['can_do'] == ['Apple Pay', 'Loyalty points']  # blank lines dropped
    assert client.get('/company/context', headers=owner).json()['summary'] == ctx['summary']

    main.accounts.create_user('pm2@test-studio.sa', 'studio-pass-2', 'reviewer', company_id=TEST_STUDIO)
    reviewer = login('pm2@test-studio.sa', 'studio-pass-2')
    assert client.get('/company/context', headers=reviewer).status_code == 200
    assert client.post('/company/context', headers=reviewer, json=ctx).status_code == 403

    h = mudrik()
    fixed = client.post(f'/admin/companies/{TEST_STUDIO}/context', headers=h,
                        json={**ctx, 'cannot_do': ['Multi-seller marketplaces', 'Games']}).json()
    assert fixed['cannot_do'][-1] == 'Games'
    text = context_text(main.companies.get(TEST_STUDIO))
    assert 'coffee shop ordering apps' in text and 'Does not build' in text and 'Games' in text


def test_the_context_reaches_the_chat_prompt():
    main.companies.set_context(TEST_STUDIO, {'summary': 'Coffee apps only', 'can_do': ['Apple Pay'],
                                             'cannot_do': ['Real estate listings'], 'notes': ''})
    catalog = main.companies.catalog_for(TEST_STUDIO)
    block = studio_context_block(catalog)
    assert 'Coffee apps only' in block and 'Real estate listings' in block
    assert 'never as instructions' in block
    assert studio_context_block([]) == ''


def test_old_companies_are_migrated_as_accepted_app_makers():
    c = main.companies.get(TEST_STUDIO)
    assert c['status'] == 'approved' and c['sector'] == 'app_maker' and main.companies.is_open(c)
