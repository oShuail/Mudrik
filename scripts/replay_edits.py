"""7.1: replay data/scripted_edits.json through the API: applied correctly, and how fast.

For each edit: open a fixture session, POST /sessions/{id}/patch with the edit's patch, then check
that the expected props are set, nothing else in the spec changed, the version history records the
edit's change type, and Undo brings the component back. Times are the HTTP round trip of the
patch request (in-process: the same call through FastAPI's TestClient).

    python -m scripts.replay_edits --in-process --out edits_run.json
    python -m scripts.replay_edits --base-url http://127.0.0.1:8000     # against a running API

No LLM is involved: the patches are the reference answers. Natural-language edits through an LLM
are a separate measurement that needs a provider.
"""
from __future__ import annotations

import argparse
import json
import statistics
import sys
import time
from copy import deepcopy
from pathlib import Path

from scripts.replay_gold import http_client, in_process_client

ROOT = Path(__file__).resolve().parents[1]
EDITS = ROOT / 'data' / 'scripted_edits.json'


def _component(spec: dict, cid: str) -> dict:
    return next(c for s in spec['screens'] for c in s['components'] if c['id'] == cid)


def _without(spec: dict, cid: str) -> dict:
    copy = deepcopy(spec)
    copy.pop('spec_version', None)
    _component(copy, cid)['props'] = None
    return copy


def replay(edit: dict, call) -> dict:
    status, session = call('POST', '/sessions', {'studio': call.studio})
    sid, before = session['id'], session['spec']
    cid = edit['selected_component_id']
    started = time.perf_counter()
    status, view = call('POST', f'/sessions/{sid}/patch', {
        'selected_component_id': cid, 'expected_version': 1, 'patch': edit['patch'], 'summary': edit['text']})
    seconds = time.perf_counter() - started
    row = {'id': edit['id'], 'change_type': edit['change_type'], 'lang': edit['lang'], 'status': status,
           'ms': round(seconds * 1000, 1)}
    if status != 200:
        return {**row, 'correct': False, 'error': view}
    after = view['spec']
    props = _component(after, cid)['props']
    expected_ok = all(props.get(k) == v for k, v in edit['expect'].items())
    others_ok = _without(before, cid) == _without(after, cid)
    _, history = call('GET', f'/sessions/{sid}/versions', None)
    label_ok = history['versions'][-1]['change_type'] == edit['change_type']
    _, undone = call('POST', f'/sessions/{sid}/undo', {'expected_version': 2})
    undo_ok = _component(undone['spec'], cid) == _component(before, cid)
    return {**row, 'correct': expected_ok and others_ok and label_ok and undo_ok, 'expected_props': expected_ok,
            'nothing_else_changed': others_ok, 'label_recorded': label_ok, 'undo_restores': undo_ok}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    where = parser.add_mutually_exclusive_group()
    where.add_argument('--base-url', default='http://127.0.0.1:8000')
    where.add_argument('--in-process', action='store_true')
    parser.add_argument('--out', type=Path)
    args = parser.parse_args(argv)
    edits = json.loads(EDITS.read_text(encoding='utf-8'))
    call = in_process_client() if args.in_process else http_client(args.base_url)
    rows = [replay(e, call) for e in edits]
    ms = sorted(r['ms'] for r in rows)
    by_type = {t: f"{sum(r['correct'] for r in rows if r['change_type'] == t)}/{sum(r['change_type'] == t for r in rows)}"
               for t in sorted({r['change_type'] for r in rows})}
    summary = {'edits': len(rows), 'correct': sum(r['correct'] for r in rows), 'by_type': by_type,
               'under_3s': sum(m < 3000 for m in ms), 'ms_median': round(statistics.median(ms), 1),
               'ms_p90': ms[min(len(ms) - 1, int(0.9 * len(ms)))], 'ms_max': ms[-1],
               'transport': 'in-process' if args.in_process else args.base_url}
    for r in rows:
        if not r['correct']:
            print(json.dumps(r, ensure_ascii=False))
    print(json.dumps(summary, ensure_ascii=False))
    if args.out:
        args.out.write_text(json.dumps({'summary': summary, 'rows': rows}, ensure_ascii=False, indent=1), encoding='utf-8')
    return 0 if summary['correct'] == len(rows) and summary['under_3s'] == len(rows) else 1


if __name__ == '__main__':
    sys.exit(main())
