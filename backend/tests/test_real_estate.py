"""Real estate module: the engines against the hand-worked demo briefs (RE-H2), the chat to a brief,
edits with the impact card, the preview, uploads, and the office review and approval."""
import json
import shutil
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from backend import main
from backend.main import app
from backend.real_estate import board, edits, intake, layout, program
from backend.real_estate.brief_schemas import BriefSpec, Budget, Family, Land, Street
from backend.real_estate.data import RealEstateUnavailable, load

ROOT = Path(__file__).resolve().parents[2]
GOLD = json.loads((ROOT / 'data/real_estate/gold/re_demo_briefs.json').read_text(encoding='utf-8'))['briefs']
EDITS = json.loads((ROOT / 'data/real_estate/gold/re_scripted_edits.json').read_text(encoding='utf-8'))['edits']
OFFICE, OFFICE_EMAIL, OFFICE_PASSWORD = 'test-office', 'admin@test-office.sa', 'office-pass-1'
client = TestClient(app)


def gold_spec(g) -> BriefSpec:
    fam = g['family']
    family = Family(people=fam['people'], adults=fam['adults'], children=fam['children'], elderly=fam['elderly'],
                    majlis='separate' if 'separate' in fam['majlis'] else 'one',
                    staff=['maid', 'driver'] if 'driver' in fam['staff'] else ['maid'])
    p = g['plot']
    land = Land(district=p['district'], area_m2=p['area_m2'], frontage_m=p['frontage_m'], depth_m=p['depth_m'],
                streets=[Street(**s) for s in p['streets']])
    return BriefSpec(land=land, family=family, budget=Budget(max_sar=g['budget_sar_max']),
                     floors=program.default_floors(load(), family, g.get('basement_m2')))


# ---- engines against the hand-worked numbers -----------------------------------------------------------
@pytest.mark.parametrize('g', GOLD, ids=[g['id'] for g in GOLD])
def test_rules_engine_matches_the_hand_worked_briefs(g):
    b = board.compute(gold_spec(g))
    a = b['allowed']
    assert {k: v['m'] for k, v in a['setbacks'].items()} == g['setbacks_m']
    assert a['envelope']['m2'] == g['allowed']['envelope_m2']
    assert (a['floors']['ground']['m2'], a['floors']['first']['m2'], a['floors']['upper_annex']['m2']) == \
        (g['allowed']['ground_m2'], g['allowed']['first_m2'], g['allowed']['upper_annex_m2'])
    assert a['total_m2'] == g['allowed']['total_m2'] and a['parking_spaces'] == g['allowed']['parking_spaces']
    assert a['max_height_m'] == g['allowed']['max_height_m'] == 12
    # every rule result cites its source, and shows both values where MOMAH 2024 and the Amanah form differ
    assert 'page' in a['floors']['ground']['source'] and a['floors']['ground']['values'] == {'momah_2024': 75, 'amanah_form': 60}


@pytest.mark.parametrize('g', GOLD, ids=[g['id'] for g in GOLD])
def test_program_cost_and_fees_match_the_hand_worked_briefs(g):
    spec = gold_spec(g)
    b = board.compute(spec)
    floors = {f['key']: f for f in b['floors']}
    for key, want in g['floors'].items():
        assert floors[key]['gross_m2'] == want['gross_m2']
        if want.get('rooms'):
            assert floors[key]['net_m2'] == want['net_m2']
            got = [(s['room'], s['count'], s['m2']) for s in floors[key]['spaces']]
            assert got == [(r['room'], r['count'], r['m2']) for r in want['rooms']]
    assert b['total_m2'] == g['total_built_m2']
    assert (b['cost']['build']['low'], b['cost']['build']['high']) == (g['build_cost_sar']['low'], g['build_cost_sar']['high'])
    assert b['cost']['permit_fee']['value'] == g['permit_fee_sar']['value']
    assert b['cost']['budget_check'] == g['budget_check']
    assert 'بدون الأرض' in b['cost']['excludes_ar'] and b['cost']['design_fee'] is None   # no office fee set: no number


def test_design_fee_is_the_offices_own_setting():
    spec = gold_spec(GOLD[0])
    pct = board.compute(spec, {'method': 'percent_of_build', 'rate': 3})['cost']['design_fee']
    assert (pct['low'], pct['high']) == (round(2141430 * .03), round(2507040 * .03))
    per = board.compute(spec, {'method': 'per_m2', 'rate': 40})['cost']['design_fee']
    assert per['low'] == per['high'] == round(522.3 * 40)


@pytest.mark.parametrize('g', GOLD, ids=[g['id'] for g in GOLD])
def test_preview_blocks_stay_inside_the_envelope_and_match_the_floor_areas(g):
    spec = gold_spec(g)
    b = board.compute(spec)
    p = b['preview']
    assert p['available'] and layout.inside(p) and b['preview_inside'] and p['top_m'] <= 12
    for f in b['floors']:
        drawn = round(sum(x['area_m2'] for x in p['blocks'] if x['floor'] == f['key']), 1)
        assert abs(drawn - f['gross_m2']) <= 0.2, f['key']
    assert {x['zone'] for x in p['blocks']} <= {'guest', 'circulation', 'family', 'private', 'service', 'parking'}
    for text in ('زيد غرفة نوم', 'أبي قبو 250 متر'):
        parsed = edits.parse(text, spec, load())
        after = board.compute(edits.apply(spec, parsed['ops'], load()))
        assert layout.inside(after['preview'])
    assert any(x['floor'] == 'basement' for x in board.compute(edits.apply(spec, [{'op': 'basement', 'm2': 250}], load()))['preview']['blocks'])


def test_guests_are_by_the_street_and_service_at_the_back():
    p = board.compute(gold_spec(GOLD[0]))['preview']
    ground = sorted((x for x in p['blocks'] if x['floor'] == 'ground'), key=lambda x: x['y'])
    assert ground[0]['zone'] == 'guest' and ground[-1]['zone'] == 'service'
    assert ground[0]['y'] == p['envelope']['y0']   # starts at the front setback


def test_over_the_allowed_area_is_flagged_and_never_drawn_outside():
    spec = gold_spec(GOLD[1])
    big = edits.apply(spec, [{'op': 'add', 'room': 'bedroom', 'floor': 'ground', 'count': 6}], load())
    b = board.compute(big)
    assert any(f['id'] == 'over-ground' for f in b['flags'])
    assert 'ground' in b['preview']['clipped'] and layout.inside(b['preview'])


def test_missing_data_file_makes_only_real_estate_unavailable(tmp_path):
    root = tmp_path / 're'
    shutil.copytree(ROOT / 'data/real_estate/clean', root / 'clean')
    shutil.copytree(ROOT / 'data/real_estate/reports', root / 'reports')
    shutil.copy(ROOT / 'data/real_estate/clean_checksums.txt', root)
    assert load(root).gross_factor == 1.5798
    (root / 'clean/room_sizes.csv').write_text('changed', encoding='utf-8')
    with pytest.raises(RealEstateUnavailable, match='checksums'):
        load.__wrapped__(root)
    (root / 'clean/zoning_rules.json').unlink()
    with pytest.raises(RealEstateUnavailable, match='missing'):
        load.__wrapped__(root)


# ---- chat to brief (RE-R1, RE-A2) ------------------------------------------------------------------------
@pytest.mark.parametrize('g', GOLD, ids=[g['id'] for g in GOLD])
def test_first_message_gives_the_right_land_family_and_budget(g):
    d = intake.extract(g['message'])
    assert intake.next_questions(d, 0) == []          # nothing required is missing: 0 rounds
    spec = intake.build(d, load(), 'ar')
    assert spec.land.area_m2 == g['plot']['area_m2']
    assert (spec.land.frontage_m, spec.land.depth_m) == (g['plot']['frontage_m'], g['plot']['depth_m'])
    assert [s.width_m for s in spec.land.streets] == [s['width_m'] for s in g['plot']['streets']]
    assert spec.family.people == g['family']['people'] and spec.family.elderly == g['family']['elderly']
    assert spec.budget.max_sar == g['budget_sar_max']
    b = board.compute(spec)
    assert b['allowed']['total_m2'] == g['allowed']['total_m2'] and b['total_m2'] == g['total_built_m2']


EN_MESSAGES = {
    'BR01': 'I have a 600 m2 plot in Al Narjis, 20 by 30, on a 20 m street. A villa for my family of 7, separate majlis, budget 2.2 million SAR',
    'BR02': 'My plot in Al Qura is 400 m2, 20 by 20 on a 12 m street. A villa for me and my wife and our two kids, and my mother lives with us and cannot use stairs. Budget 1.3 million',
    'BR03': 'I have a 625 m2 corner plot, 25 by 25, streets 20 and 15. Family of 9 with my father. Two majlis and a 250 m2 basement for parking. Budget 4.2 million SAR',
}


@pytest.mark.parametrize('g', GOLD, ids=[g['id'] for g in GOLD])
def test_the_same_briefs_in_english(g):
    spec = intake.build(intake.extract(EN_MESSAGES[g['id']]), load(), 'en')
    b = board.compute(spec)
    assert b['allowed']['total_m2'] == g['allowed']['total_m2'] and b['total_m2'] == g['total_built_m2']
    assert spec.budget.max_sar == g['budget_sar_max'] and spec.family.elderly == g['family']['elderly']


def test_english_message_and_money_words():
    d = intake.extract('I have a 600 m2 plot in Al Narjis, 20 by 30, on a 20 m street. Family of 7, budget 2.2 million SAR')
    assert (d['area_m2'], d['frontage_m'], d['depth_m'], d['street_widths'], d['people'], d['budget_sar']) == \
        (600, 20, 30, [20], 7, 2_200_000)
    for text, want in (('مليونين و200 ألف', 2_200_000), ('مليون و300', 1_300_000), ('4 ملايين و200 ألف', 4_200_000),
                       ('الميزانية مليونين ونص', 2_500_000), ('ميزانيتي 800 ألف ريال', 800_000), ('١٫٥ مليون', 1_500_000)):
        assert intake._money(intake.norm(text)) == want, text


# ---- API: the whole flow ---------------------------------------------------------------------------------
def office_headers():
    if OFFICE not in main.companies.ids():
        main.companies.create_company('Test Office', OFFICE, 'real_estate')
        main.accounts.create_user(OFFICE_EMAIL, OFFICE_PASSWORD, 'admin', company_id=OFFICE)
    r = client.post('/auth/login', json={'email': OFFICE_EMAIL, 'password': OFFICE_PASSWORD})
    return {'Authorization': f"Bearer {r.json()['token']}"}


def new_brief():
    office_headers()
    r = client.post('/briefs', json={'studio': OFFICE})
    assert r.status_code == 201, r.text
    return r.json()['id']


def say(sid, text, v=None):
    r = client.post(f'/briefs/{sid}/messages', json={'text': text, 'expected_version': v})
    assert r.status_code == 200, r.text
    return r.json()


def test_short_message_reaches_a_full_brief_in_two_rounds():
    sid = new_brief()
    b = say(sid, 'عندي أرض في النرجس وأبي أبني فلة لعائلتي')
    assert b['state'] == 'clarifying' and b['messages'][-1]['asked'][:2] == ['land_area', 'front_street']
    b = say(sid, '600 متر، 20 في 30، على شارع 20')
    assert b['state'] == 'clarifying' and b['messages'][-1]['asked'] == ['people', 'majlis', 'budget']
    b = say(sid, 'سبعة، مجلس رجال ونساء، والميزانية مليونين و200 ألف')
    assert b['state'] == 'editing' and b['version'] == 1
    assert b['board']['total_m2'] == 522.3 and b['board']['allowed_total_m2'] == 936.0
    assert b['spec']['land']['district'] == 'حي النرجس' and b['preview']['status'] == 'draft'


def test_after_two_rounds_the_brief_is_built_with_open_questions():
    sid = new_brief()
    say(sid, 'أبي فلة')
    say(sid, 'ما أدري')
    b = say(sid, 'بعدين')
    assert b['state'] == 'editing'
    assert {q['slot'] for q in b['spec']['open_questions']} >= {'land_area', 'budget'}
    assert b['board']['allowed_total_m2'] is None   # nothing guessed


def test_edits_impact_card_undo_and_the_app_routes_stay_apart():
    sid = new_brief()
    b = say(sid, GOLD[0]['message'])
    v = b['version']
    b = say(sid, 'سمّ صالة العائلة إلى الصالة الكبيرة', v)          # cosmetic: applies at once
    assert b['version'] == v + 1 and b['board']['total_m2'] == 522.3
    b = say(sid, 'زيد غرفة نوم', b['version'])                      # area and cost: the card first
    assert b['state'] == 'impact_confirm' and b['version'] == v + 1
    card = b['pending']['details']
    assert card['delta_m2'] == 25.9 and card['before']['total_m2'] == 522.3 and card['after']['total_m2'] == 548.2
    assert card['after']['low'] > card['before']['low']
    assert client.post(f'/briefs/{sid}/messages', json={'text': 'تشطيب فاخر'}).status_code == 409
    pid = b['pending']['id']
    b = client.post(f'/briefs/{sid}/impact/{pid}/confirm', json={'expected_version': v + 1}).json()
    assert b['state'] == 'editing' and b['version'] == v + 2 and b['board']['total_m2'] == 548.2
    b = client.post(f'/briefs/{sid}/undo', json={'expected_version': v + 2}).json()
    assert b['board']['total_m2'] == 522.3
    b = say(sid, 'زيد غرفة نوم', b['version'])
    b = client.post(f"/briefs/{sid}/impact/{b['pending']['id']}/cancel", json={'expected_version': b['version']}).json()
    assert b['board']['total_m2'] == 522.3 and b['state'] == 'editing'
    # a brief is not an app project, and the reverse
    assert client.get(f'/sessions/{sid}').status_code == 404
    app_sid = client.post('/sessions/intake', json={'studio': 'test-studio'}).json()['id']
    assert client.get(f'/briefs/{app_sid}').status_code == 404
    assert client.post('/sessions/intake', json={'studio': OFFICE}).status_code == 422
    assert client.post('/briefs', json={'studio': 'test-studio'}).status_code == 422
    mine = {s['id']: s for s in client.get('/me/sessions').json()}
    assert mine[sid]['sector'] == 'real_estate' and mine[app_sid]['sector'] == 'app_maker'


def test_vague_message_gets_options_and_nothing_changes_until_one_is_picked():
    sid = new_brief()
    b = say(sid, GOLD[0]['message'])
    v = b['version']
    b = say(sid, 'مو حاسة إنه بيت عائلة', v)
    msg = b['messages'][-1]
    assert b['version'] == v and len(msg['options']) >= 2 and 'ops' not in msg['options'][0]
    grow = next(o for o in msg['options'] if o['id'].startswith('grow-'))
    assert '37.2' in grow['text_ar']                                  # the top of the usual range, from the data
    b = client.post(f'/briefs/{sid}/options', json={'message_id': msg['id'], 'option_id': grow['id'], 'expected_version': v}).json()
    assert b['state'] == 'impact_confirm'                             # it changes area, so the card comes first


@pytest.mark.parametrize('e', EDITS, ids=[e['id'] for e in EDITS])
def test_twenty_scripted_edits_take_the_right_route(e):
    spec = intake.build(intake.extract(GOLD[0]['message']), load(), 'ar')
    parsed = edits.parse(e['text'], spec, load())
    if e['route'] == 'clarify':
        assert parsed.get('options'), e
        return
    new = edits.apply(spec, parsed['ops'], load())
    before, after = board.compute(spec), board.compute(new)
    route = 'impact' if edits.needs_impact(before, after, spec, new) else 'direct'
    assert route == e['route'], (e, parsed)
    if route == 'direct':   # nothing that changes area or cost is ever applied directly
        assert after['total_m2'] == before['total_m2'] and after['cost']['build'] == before['cost']['build']
    if 'delta_m2' in e:
        assert round(after['total_m2'] - before['total_m2'], 1) == e['delta_m2']


def _brief_with_upload():
    sid = new_brief()
    b = say(sid, GOLD[0]['message'])
    png = b'\x89PNG\r\n\x1a\n' + b'0' * 100
    bad = client.post(f'/briefs/{sid}/uploads', data={'kind': 'sketch'}, files={'file': ('صك الأرض.png', png, 'image/png')})
    assert bad.status_code == 422 and 'deed' in bad.text
    assert client.post(f'/briefs/{sid}/uploads', data={'kind': 'photo'}, files={'file': ('a.pdf', b'%PDF', 'application/pdf')}).status_code == 422
    r = client.post(f'/briefs/{sid}/uploads', data={'kind': 'sketch', 'expected_version': str(b['version'])},
                    files={'file': ('kroki.png', png, 'image/png')})
    assert r.status_code == 200, r.text
    up = r.json()['spec']['uploads'][0]
    assert up['kind'] == 'sketch' and client.get(f"/briefs/{sid}/uploads/{up['id']}").content == png
    return sid, up['id']


def test_uploads_keep_sketches_and_photos_but_never_deeds():
    _brief_with_upload()


def test_office_reviews_pins_a_comment_to_a_block_and_approves_with_a_stamp():
    h = office_headers()
    assert client.post('/company/settings', headers=h, json={'design_fee': {'method': 'percent_of_build', 'rate': 3}}).status_code == 200
    sid, upload_id = _brief_with_upload()
    b = client.get(f'/briefs/{sid}').json()
    assert b['board']['cost']['design_fee']['method'] == 'percent_of_build'
    assert client.post(f'/briefs/{sid}/submit', json={'expected_version': b['version'], 'reviewed': False}).status_code == 422
    sent = client.post(f'/briefs/{sid}/submit', json={'expected_version': b['version'], 'reviewed': True}).json()
    assert sent['brief']['preview']['status'] == 'sent' and sent['brief']['state'] == 'submitted'
    assert client.post(f'/briefs/{sid}/messages', json={'text': 'زيد غرفة نوم'}).status_code == 409  # locked
    row = next(r for r in client.get('/company/submissions', headers=h).json() if r['session_id'] == sid)
    assert row['sector'] == 'real_estate' and row['budget_fit'] == 'may_exceed' and row['estimate']['total_m2'] == 522.3
    sub = client.get(f"/company/submissions/{row['id']}", headers=h).json()
    assert sub['board']['preview']['blocks'] and sub['brief']['uploads'][0]['id'] == upload_id
    assert client.get(f"/company/submissions/{row['id']}/uploads/{upload_id}", headers=h).status_code == 200
    block = sub['board']['preview']['blocks'][0]['id']
    bad = client.post(f"/company/submissions/{row['id']}/decision", headers=h, json={
        'decision': 'request_changes', 'comments': [{'target_type': 'block', 'target_id': 'nowhere', 'text': 'x'}]})
    assert bad.status_code == 422
    ok = client.post(f"/company/submissions/{row['id']}/decision", headers=h, json={
        'decision': 'request_changes', 'comments': [{'target_type': 'block', 'target_id': block, 'text': 'الضيافة على الشارع الجانبي'}]})
    assert ok.status_code == 200 and ok.json()['status'] == 'changes_requested'
    b = client.post(f'/briefs/{sid}/reopen', json={'expected_version': b['version']}).json()
    assert b['state'] == 'editing' and b['submission']['comments'][0]['target_id'] == block
    b = client.post(f'/briefs/{sid}/submit', json={'expected_version': b['version'], 'reviewed': True}).json()['brief']
    row = next(r for r in client.get('/company/submissions', headers=h).json() if r['session_id'] == sid and r['status'] == 'submitted')
    client.post(f"/company/submissions/{row['id']}/decision", headers=h, json={'decision': 'approve'})
    b = client.get(f'/briefs/{sid}').json()
    assert b['preview']['status'] == 'approved' and b['preview']['stamp']['office'] == 'Test Office'
    assert b['preview']['stamp']['version'] == b['version']
    # an edit after approval: reopen, and the preview is a draft again until the office approves again
    b = client.post(f'/briefs/{sid}/reopen', json={'expected_version': b['version']}).json()
    assert b['state'] == 'editing' and b['preview']['status'] == 'draft' and b['preview']['approved_version'] == b['version']
    b = say(sid, 'المجلس جنب المدخل', b['version'])
    assert b['preview']['status'] == 'draft'


# ---- the illustrative house and its options ------------------------------------------------------------
def _overlap(a, b):
    return min(a['x1'], b['x1']) - max(a['x0'], b['x0']) > 1e-3 and min(a['y1'], b['y1']) - max(a['y0'], b['y0']) > 1e-3


@pytest.mark.parametrize('g', GOLD, ids=[g['id'] for g in GOLD])
def test_every_house_option_is_a_clean_plan_inside_the_envelope(g):
    spec = intake.build(intake.extract(g['message']), load(), 'ar')
    b = board.compute(spec)
    assert [o['id'] for o in b['house_options']] == ['modern', 'najdi', 'classic']
    env = b['allowed']['envelope']
    for o in b['house_options']:
        h = o['house']
        assert h['available'] and h['top_m'] <= h['max_height_m']
        stairs = {(f['stair']['x0'], f['stair']['y0']) for f in h['floors'] if f.get('stair')}
        assert len(stairs) == 1, 'the stair is in the same place on every floor'
        brief_rooms = {f['key']: sum(s['count'] for s in f['spaces']) for f in b['floors']}
        for f in h['floors']:
            fp, rooms = f['rect'], f['rooms']
            if f['key'] != 'basement':
                assert env['x0'] - 1e-6 <= fp['x0'] and fp['x1'] <= env['x1'] + 1e-6 and env['y0'] - 1e-6 <= fp['y0'] and fp['y1'] <= env['y1'] + 1e-6
                assert len(rooms) == brief_rooms[f['key']], 'every room of the brief is drawn'
                assert abs(f['area_m2'] - next(x['gross_m2'] for x in b['floors'] if x['key'] == f['key'])) < 0.5
            for i, r in enumerate(rooms):
                assert fp['x0'] - 1e-6 <= r['x0'] < r['x1'] <= fp['x1'] + 1e-6 and fp['y0'] - 1e-6 <= r['y0'] < r['y1'] <= fp['y1'] + 1e-6
                assert min(r['x1'] - r['x0'], r['y1'] - r['y0']) >= 1.15, r['label_en']
                assert r['doors'], 'every room has a door'
                assert not any(_overlap(r, x) for x in rooms[i + 1:] + ([f['stair']] if f.get('stair') else []))
            assert f['walls'] and all(w['b'] > w['a'] for w in f['walls'])


def test_the_client_picks_and_switches_the_house_option():
    sid = new_brief()
    b = say(sid, GOLD[0]['message'])
    assert b['board']['house']['design'] == 'modern'
    v = b['version']
    b = client.post(f'/briefs/{sid}/design', json={'design': 'najdi', 'expected_version': v}).json()
    assert b['board']['house']['design'] == 'najdi' and b['version'] == v + 1 and b['board']['total_m2'] == 522.3
    b = say(sid, 'خله كلاسيك', b['version'])                    # also in words, applied at once
    assert b['board']['house']['design'] == 'classic' and b['state'] == 'editing'
    b = say(sid, 'زيد غرفة نوم', b['version'])                    # options are redrawn after any change
    b = client.post(f"/briefs/{sid}/impact/{b['pending']['id']}/confirm", json={'expected_version': b['version']}).json()
    first = next(f for f in b['board']['house']['floors'] if f['key'] == 'first')
    assert sum(1 for r in first['rooms'] if r['room'] == 'bedroom') == 5 and b['board']['house']['design'] == 'classic'
    sent = client.post(f'/briefs/{sid}/submit', json={'expected_version': b['version'], 'reviewed': True}).json()['brief']
    r = client.post(f'/briefs/{sid}/design', json={'design': 'najdi', 'expected_version': sent['version']})
    assert r.status_code == 409 and client.get(f'/briefs/{sid}').json()['board']['house']['design'] == 'classic'   # locked at the office


def test_the_client_changes_the_plot_in_the_chat_after_the_first_brief():
    sid = new_brief()
    b = say(sid, GOLD[0]['message'])
    v, before = b['version'], b['board']['allowed']['plot_m2']
    b = say(sid, 'غيّر مساحة الأرض إلى 1000 متر، 25 في 40', v)
    assert b['pending'] and b['state'] == 'impact_confirm'                  # the plot moves what is allowed: impact card first
    b = client.post(f"/briefs/{sid}/impact/{b['pending']['id']}/confirm", json={'expected_version': b['version']}).json()
    land = client.get(f'/briefs/{sid}').json()['spec']['land']
    assert (land['area_m2'], land['frontage_m'], land['depth_m']) == (1000, 25, 40) and b['version'] == v + 1
    assert b['board']['allowed']['plot_m2'] == 1000 != before
    b = say(sid, 'the plot is 800 m2', b['version'])                   # area alone keeps the shape of the plot
    b = client.post(f"/briefs/{sid}/impact/{b['pending']['id']}/confirm", json={'expected_version': b['version']}).json()
    land = client.get(f'/briefs/{sid}').json()['spec']['land']
    assert land['area_m2'] == 800 and abs(land['frontage_m'] * land['depth_m'] - 800) < 40
    b = say(sid, 'زيد غرفة نوم', b['version'])                          # other edits still route as before
    assert b['pending'] and 'land' not in json.dumps(b['pending'].get('card', {}).get('summary_en', ''))


def test_the_chat_names_what_it_did_not_understand_and_answers_questions():
    sid = new_brief()
    b = say(sid, GOLD[0]['message'])
    b = say(sid, 'خله نجدي، وشي غريب ما له معنى', b['version'])
    texts = [m['text'] for m in b['messages'] if m['role'] == 'assistant'][-2:]
    assert texts[0].startswith('تم: التصميم: نجدي') and '«شي غريب ما له معنى»' in texts[1]
    b = say(sid, 'كم سعر الحديد؟', b['version'])
    assert 'المكتب' in b['messages'][-1]['text'] and b['messages'][-1]['role'] == 'assistant'
