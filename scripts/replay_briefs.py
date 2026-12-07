"""RE-E4: run the real estate chain end to end, in process, on a throwaway database, and measure it.

For each of the 3 hand-worked demo briefs (data/real_estate/gold/re_demo_briefs.json): the client's first
message through the API, the rounds of questions, the board against the hand-worked numbers, two edits
("add a bedroom" with the impact card, "a basement"), the preview inside the envelope, send, the office's
approval and its stamp, and an edit after approval (back to draft). Plus the 20 scripted edits
(re_scripted_edits.json) and 3 short first messages that need questions.

    python -m scripts.replay_briefs --out /tmp/re_replay.json
No LLM: the deterministic reader only (set MUDRIK_LLM_PROVIDER to also use a provider's draft)."""
from __future__ import annotations

import argparse
import json
import os
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default='')
    args = ap.parse_args(argv)
    tmp = tempfile.mkdtemp()
    os.environ['DATABASE_URL'] = f'sqlite:///{tmp}/replay.db'
    os.environ.setdefault('MUDRIK_SECRET', 'replay')
    from fastapi.testclient import TestClient

    from backend import main as api
    from backend.real_estate import board, edits, intake, layout
    from backend.real_estate.data import load

    c = TestClient(api.app)
    api.companies.create_company('Replay Office', 'replay-office', 'real_estate')
    api.accounts.create_user('office@replay.test', 'replay-pass-1', 'admin', company_id='replay-office')
    office = {'Authorization': 'Bearer ' + c.post('/auth/login', json={'email': 'office@replay.test', 'password': 'replay-pass-1'}).json()['token']}
    c.post('/company/settings', headers=office, json={'design_fee': {'method': 'percent_of_build', 'rate': 3}, 'services': ''})
    gold = json.loads((ROOT / 'data/real_estate/gold/re_demo_briefs.json').read_text(encoding='utf-8'))['briefs']
    results = {'briefs': [], 'short_messages': [], 'edits': []}

    def client_headers(i):
        tok, _ = api.accounts.signup_client(f'client{i}-{time.time_ns()}@replay.test', 'replay-pass-1', 'Replay')
        return {'Authorization': f'Bearer {tok}'}

    for i, g in enumerate(gold):
        h = client_headers(i)
        t0 = time.perf_counter()
        sid = c.post('/briefs', headers=h, json={'studio': 'replay-office'}).json()['id']
        v = c.post(f'/briefs/{sid}/messages', headers=h, json={'text': g['message']}).json()
        rounds = sum(1 for m in v['messages'] if m.get('asked'))
        ms = round((time.perf_counter() - t0) * 1000, 1)
        b = v['board']
        fl = {f['key']: f['gross_m2'] for f in b['floors']}
        checks = {
            'allowed_per_floor': [b['allowed']['floors'][k]['m2'] for k in ('ground', 'first', 'upper_annex')] ==
                                 [g['allowed']['ground_m2'], g['allowed']['first_m2'], g['allowed']['upper_annex_m2']],
            'parking': b['allowed']['parking_spaces'] == g['allowed']['parking_spaces'],
            'floor_areas': all(fl.get(k) == x['gross_m2'] for k, x in g['floors'].items()),
            'total_m2': b['total_m2'] == g['total_built_m2'],
            'cost_range': (b['cost']['build']['low'], b['cost']['build']['high']) == (g['build_cost_sar']['low'], g['build_cost_sar']['high']),
            'permit_fee': b['cost']['permit_fee']['value'] == g['permit_fee_sar']['value'],
            'budget_check': b['cost']['budget_check'] == g['budget_check'],
            'preview_inside': layout.inside(b['preview']),
        }
        ver = v['version']
        r = c.post(f'/briefs/{sid}/messages', headers=h, json={'text': 'زيد غرفة نوم', 'expected_version': ver}).json()
        card_first = r['state'] == 'impact_confirm' and r['version'] == ver
        r = c.post(f"/briefs/{sid}/impact/{r['pending']['id']}/confirm", headers=h, json={'expected_version': ver}).json()
        r2 = c.post(f'/briefs/{sid}/messages', headers=h, json={'text': 'أبي قبو 150 متر', 'expected_version': r['version']}).json()
        r2 = c.post(f"/briefs/{sid}/impact/{r2['pending']['id']}/confirm", headers=h, json={'expected_version': r2['version']}).json()
        inside_after = layout.inside(r2['board']['preview'])
        sent = c.post(f'/briefs/{sid}/submit', headers=h, json={'expected_version': r2['version'], 'reviewed': True}).json()['brief']
        sub = next(x for x in c.get('/company/submissions', headers=office).json() if x['session_id'] == sid)
        c.post(f"/company/submissions/{sub['id']}/decision", headers=office, json={'decision': 'approve'})
        approved = c.get(f'/briefs/{sid}', headers=h).json()
        reopened = c.post(f'/briefs/{sid}/reopen', headers=h, json={'expected_version': approved['version']}).json()
        results['briefs'].append({
            'id': g['id'], 'rounds': rounds, 'ms_to_board': ms, 'checks': checks, 'all_match': all(checks.values()),
            'add_bedroom_card_first': card_first, 'delta_bedroom_m2': round(r['board']['total_m2'] - b['total_m2'], 1),
            'preview_inside_after_edits': inside_after, 'sent_status': sent['preview']['status'],
            'approved_status': approved['preview']['status'], 'stamp': bool(approved['preview']['stamp']),
            'after_reopen_status': reopened['preview']['status'],
        })

    for text in ('عندي أرض في النرجس وأبي أبني فلة لعائلتي', 'أبي فلة على أرض 400 متر', 'I want to build a villa for my family in Riyadh'):
        h = client_headers(99)
        sid = c.post('/briefs', headers=h, json={'studio': 'replay-office'}).json()['id']
        v = c.post(f'/briefs/{sid}/messages', headers=h, json={'text': text}).json()
        en = text[0].isascii()
        land = '20 by 30, 600 m2, on a 20 m street' if en else '600 متر، 20 في 30، على شارع 20'
        fam = 'family of 7, budget 2.2 million SAR' if en else 'سبعة، مجلس رجال ونساء، والميزانية مليونين و200 ألف'
        for _ in range(3):   # the client answers what was asked, in one reply per round
            if v['state'] == 'editing':
                break
            asked = v['messages'][-1].get('asked') or []
            parts = ([land] if set(asked) & {'land_area', 'land_dims', 'front_street', 'side_street'} else []) + \
                    ([fam] if set(asked) & {'people', 'majlis', 'budget'} else [])
            v = c.post(f'/briefs/{sid}/messages', headers=h, json={'text': '، '.join(parts) if not en else ', '.join(parts)}).json()
        results['short_messages'].append({'text': text, 'rounds': sum(1 for m in v['messages'] if m.get('asked')),
                                          'state': v['state'], 'open_questions': [q['slot'] for q in (v['spec'] or {}).get('open_questions', [])]})

    data = load()
    base = intake.build(intake.extract(gold[0]['message']), data, 'ar')
    for e in json.loads((ROOT / 'data/real_estate/gold/re_scripted_edits.json').read_text(encoding='utf-8'))['edits']:
        p = edits.parse(e['text'], base, data)
        if p.get('options') is not None:
            route, direct_changed = 'clarify', False
        else:
            new = edits.apply(base, p['ops'], data)
            b0, b1 = board.compute(base, data=data), board.compute(new, data=data)
            route = 'impact' if edits.needs_impact(b0, b1, base, new) else 'direct'
            direct_changed = route == 'direct' and (b0['total_m2'] != b1['total_m2'] or b0['cost']['build'] != b1['cost']['build'])
        results['edits'].append({'id': e['id'], 'text': e['text'], 'expected': e['route'], 'got': route, 'ok': route == e['route'],
                                 'cost_change_applied_directly': direct_changed})

    s = results
    s['summary'] = {
        'briefs_matching_hand_worked': f"{sum(x['all_match'] for x in s['briefs'])}/{len(s['briefs'])}",
        'max_rounds_demo_briefs': max(x['rounds'] for x in s['briefs']),
        'max_rounds_short_messages': max(x['rounds'] for x in s['short_messages']),
        'short_messages_to_full_brief': f"{sum(x['state'] == 'editing' and not x['open_questions'] for x in s['short_messages'])}/{len(s['short_messages'])}",
        'edit_routes_correct': f"{sum(x['ok'] for x in s['edits'])}/{len(s['edits'])}",
        'cost_changes_applied_directly': sum(x['cost_change_applied_directly'] for x in s['edits']),
        'preview_inside_all': all(x['checks']['preview_inside'] and x['preview_inside_after_edits'] for x in s['briefs']),
        'approval_flow': all(x['sent_status'] == 'sent' and x['approved_status'] == 'approved' and x['stamp'] and x['after_reopen_status'] == 'draft' for x in s['briefs']),
    }
    print(json.dumps(s['summary'], ensure_ascii=False, indent=2))
    if args.out:
        Path(args.out).write_text(json.dumps(s, ensure_ascii=False, indent=2), encoding='utf-8')
    return 0


if __name__ == '__main__':
    sys.exit(main())
