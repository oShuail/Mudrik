"""A company's clients (with ending and giving back access) and a design office's own villas (portfolio)."""
from fastapi.testclient import TestClient

from backend import main
from backend.main import app
from backend.services.clients import main_style, similar_works
from backend.tests.test_accounts_data import REVIEWER_EMAIL, STUDIO_EMAIL, STUDIO_PASSWORD, TEST_STUDIO

client = TestClient(app)
OFFICE, OFFICE_EMAIL, OFFICE_PASSWORD = 'works-office', 'admin@works-office.sa', 'office-pass-1'


def login(email, password):
    r = client.post('/auth/login', json={'email': email, 'password': password})
    return {'Authorization': f"Bearer {r.json()['token']}"}


def new_client(name):
    r = client.post('/auth/signup', json={'email': f'{name}@clients.sa', 'password': 'client-pass-1', 'name': name})
    return {'Authorization': f"Bearer {r.json()['token']}"}, r.json()['user']['id']


def office():
    if OFFICE not in main.companies.ids():
        main.companies.create_company('مكتب الاختبار', OFFICE, 'real_estate')
        main.accounts.create_user(OFFICE_EMAIL, OFFICE_PASSWORD, 'admin', company_id=OFFICE)
    return login(OFFICE_EMAIL, OFFICE_PASSWORD)


def test_clients_lists_projects_and_ending_access_makes_them_read_only():
    studio = login(STUDIO_EMAIL, STUDIO_PASSWORD)
    me, me_id = new_client('noura')
    sid = client.post('/sessions', json={'studio': TEST_STUDIO}, headers=me).json()['id']
    rows = client.get('/company/clients', headers=studio).json()
    mine = next(c for c in rows if c['client_id'] == me_id)
    assert mine['name'] == 'noura' and mine['access'] == 'active'
    assert [p['id'] for p in mine['projects']] == [sid] and mine['counts']['projects'] == 1

    # a reviewer can see clients but only the admin ends access
    reviewer = login(REVIEWER_EMAIL, STUDIO_PASSWORD)
    assert client.get('/company/clients', headers=reviewer).status_code == 200
    assert client.post(f'/company/clients/{me_id}/access', json={'access': 'ended'}, headers=reviewer).status_code == 403
    r = client.post(f'/company/clients/{me_id}/access', json={'access': 'ended', 'note': 'سلّمنا التطبيق'}, headers=studio)
    assert r.status_code == 200 and r.json()['access'] == 'ended'

    # the client still reads the project, but cannot change it or start a new one with this company
    assert client.get(f'/sessions/{sid}', headers=me).status_code == 200
    v = client.get(f'/sessions/{sid}', headers=me).json()['spec']['spec_version']
    blocked = client.post(f'/sessions/{sid}/undo', json={'expected_version': v}, headers=me)
    assert blocked.status_code == 403 and 'closed' in blocked.json()['detail']
    assert client.post('/sessions', json={'studio': TEST_STUDIO}, headers=me).status_code == 403
    assert client.post('/sessions/intake', json={'studio': TEST_STUDIO}, headers=me).status_code == 403
    listed = client.get('/me/sessions', headers=me).json()
    assert listed[0]['access'] == 'ended'
    row = next(c for c in client.get('/company/clients', headers=studio).json() if c['client_id'] == me_id)
    assert row['access'] == 'ended' and row['note'] == 'سلّمنا التطبيق'

    # giving access back opens it again; other clients were never affected
    client.post(f'/company/clients/{me_id}/access', json={'access': 'active'}, headers=studio)
    assert client.post('/sessions', json={'studio': TEST_STUDIO}, headers=me).status_code == 201
    other, _ = new_client('fahad')
    assert client.post('/sessions', json={'studio': TEST_STUDIO}, headers=other).status_code == 201


def test_a_company_cannot_mark_someone_who_is_not_its_client():
    studio = login(STUDIO_EMAIL, STUDIO_PASSWORD)
    _, stranger = new_client('stranger')
    assert client.post(f'/company/clients/{stranger}/access', json={'access': 'ended'}, headers=studio).status_code == 404


def test_office_works_are_saved_listed_public_and_shape_the_brief():
    h = office()
    bad = client.post('/company/works', json={'title': 'x', 'style': 'gothic', 'floors': 2, 'built_area_m2': 400}, headers=h)
    assert bad.status_code == 422
    made = []
    for title, style, area in (('فلة الملقا', 'najdi', 520), ('فلة الياسمين', 'najdi', 610), ('فلة حطين', 'modern', 480)):
        r = client.post('/company/works', json={'title': title, 'district': 'الملقا', 'style': style, 'floors': 2,
                                                'built_area_m2': area, 'extras': ['ملحق علوي']}, headers=h)
        assert r.status_code == 201, r.text
        made.append(r.json()['id'])
    r = client.post(f"/company/works/{made[2]}", json={'title': 'فلة حطين', 'style': 'modern', 'floors': 3,
                                                       'built_area_m2': 700}, headers=h)
    assert r.status_code == 200 and r.json()['floors'] == 3
    png = b'\x89PNG\r\n\x1a\n' + b'0' * 40
    assert client.post(f'/company/works/{made[0]}/image', files={'file': ('a.png', png, 'image/png')}, headers=h).status_code == 204
    assert client.post(f'/company/works/{made[0]}/image', files={'file': ('a.pdf', b'%PDF', 'application/pdf')}, headers=h).status_code == 422
    public = client.get(f'/studios/{OFFICE}/works').json()
    assert [w['title'] for w in public] == ['فلة الملقا', 'فلة الياسمين', 'فلة حطين']
    assert public[0]['has_image'] and 'demo_data' not in public[0]
    assert client.get(f'/studios/{OFFICE}/works/{made[0]}/image').content == png

    # a new brief: the office designs Najdi most, so the first concept is Najdi; similar works come with it
    sid = client.post('/briefs', json={'studio': OFFICE}).json()['id']
    msg = 'عندي أرض 600 م² في النرجس، 20 في 30، على شارع 20. أبي فلة لعائلتي، سبعة أشخاص، مجلس رجال ونساء، والميزانية حدود مليونين و200 ألف.'
    b = client.post(f'/briefs/{sid}/messages', json={'text': msg}).json()
    assert b['spec']['style']['design'] == 'najdi'
    assert b['office_works'] and b['office_works'][0]['style'] == 'najdi'
    # the client's own words win over the office's habit
    sid2 = client.post('/briefs', json={'studio': OFFICE}).json()['id']
    b2 = client.post(f'/briefs/{sid2}/messages', json={'text': msg + ' أبيها كلاسيك'}).json()
    assert b2['spec']['style']['design'] == 'classic'

    assert client.delete(f'/company/works/{made[1]}', headers=h).status_code == 204
    assert len(client.get('/company/works', headers=h).json()) == 2


def test_studio_works_are_its_past_projects_and_offices_without_works_stay_modern():
    works = client.get(f'/studios/{TEST_STUDIO}/works').json()
    assert works and {'title', 'category', 'features'} <= set(works[0])
    assert main_style([]) is None
    assert similar_works([{'style': 'modern', 'built_area_m2': 500, 'floors': 2}], None, None, None) == []
