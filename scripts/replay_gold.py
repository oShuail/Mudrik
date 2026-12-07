"""7.1: replay the 40 gold scenarios through the real API and record the end-to-end numbers.

Each scenario opens an intake session (POST /sessions/intake), sends the client's messages to
POST /sessions/{id}/messages and scores the first prototype against data/gold_scenarios.json:
valid App Spec, feature precision/recall/F1, must-haves captured, unsupported requests flagged,
time to first prototype and chat rounds to it.

It needs a configured LLM provider (MUDRIK_LLM_PROVIDER plus credentials, see README "LLM
provider"). Without one the API answers `not_configured` and the script stops with "Not run"
(exit 2): it never prints or writes numbers that were not measured.

    # API already running (python -m uvicorn backend.main:app):
    python -m scripts.replay_gold --base-url http://127.0.0.1:8000 --out replay_gold.json
    # or in-process, same code path, no server:
    python -m scripts.replay_gold --in-process --n 10

Message modes:
- joined (default): all of a scenario's client messages are sent as one chat message. The slot checker may ask follow-up questions after this
  message, so a joined scenario can finish without a prototype.
- sequential: one message per round, as a client types them; reports the round in which the
  first prototype appeared. A scenario can still end while clarification is pending; report it as such.

Scoring notes: expected_feature_ids include catalog dependencies (docs/gold_scenarios.md), so the
features compared are every *included* feature with a catalog id, whatever its source.
Unsupported requests count as flagged when that catalog id is present with status needs_review.
"""
from __future__ import annotations

import argparse
import json
import os
import uuid
import statistics
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any, Callable

ROOT = Path(__file__).resolve().parents[1]
GOLD = ROOT / 'data' / 'gold_scenarios.json'


class NotConfigured(RuntimeError):
    """The API has no LLM provider: nothing is measured."""


# ---- transport ---------------------------------------------------------------------------
def _signed_in(call_raw):
    """Sign up a throwaway client (projects need an owner) and pick the studio to send to:
    MUDRIK_TOKEN / MUDRIK_STUDIO when set, else a new eval client and the first listed studio."""
    token = os.getenv('MUDRIK_TOKEN')
    if not token:
        status, body = call_raw('POST', '/auth/signup', {'email': f'eval-{uuid.uuid4().hex[:12]}@mudrik.local',
                                                         'password': uuid.uuid4().hex, 'name': 'Evaluation run'}, None)
        if status != 201:
            raise RuntimeError(f'Could not sign up an evaluation client: {status} {body}')
        token = body['token']
    studio = os.getenv('MUDRIK_STUDIO')
    if not studio:
        _, studios = call_raw('GET', '/studios', None, None)
        if not studios:
            raise RuntimeError('No studio exists yet: create one with python -m scripts.create_studio')
        studio = studios[0]['slug']

    def call(method: str, path: str, body: dict | None = None) -> tuple[int, Any]:
        return call_raw(method, path, body, token)
    call.studio = studio
    return call


def http_client(base_url: str) -> Callable[[str, str, dict | None], tuple[int, Any]]:
    base = base_url.rstrip('/')

    def call_raw(method: str, path: str, body: dict | None, token: str | None) -> tuple[int, Any]:
        data = json.dumps(body).encode('utf-8') if body is not None else None
        headers = {'Content-Type': 'application/json', **({'Authorization': f'Bearer {token}'} if token else {})}
        req = urllib.request.Request(base + path, data=data, method=method, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=300) as r:
                return r.status, json.loads(r.read().decode('utf-8'))
        except urllib.error.HTTPError as exc:
            return exc.code, json.loads(exc.read().decode('utf-8') or 'null')
    return _signed_in(call_raw)


def in_process_client() -> Callable[[str, str, dict | None], tuple[int, Any]]:
    """The API in this process, on a throwaway SQLite database (never the real one), with the
    fixture endpoint on and one evaluation studio started from the sample catalog."""
    import sys as _sys
    if 'backend.main' not in _sys.modules:
        import tempfile
        os.environ['DATABASE_URL'] = f"sqlite:///{tempfile.mkdtemp(prefix='mudrik-eval-')}/eval.db"
        os.environ.setdefault('MUDRIK_SECRET', uuid.uuid4().hex)
    os.environ['MUDRIK_ENABLE_FIXTURE'] = '1'
    from fastapi.testclient import TestClient

    import backend.main as main
    if not main.companies.ids():
        main.companies.create_company('Evaluation studio', 'eval-studio')
    client = TestClient(main.app)

    def call_raw(method: str, path: str, body: dict | None, token: str | None) -> tuple[int, Any]:
        r = client.request(method, path, json=body, headers={'Authorization': f'Bearer {token}' if token else ''})
        return r.status_code, r.json()
    return _signed_in(call_raw)


# ---- scoring -----------------------------------------------------------------------------
def score(scenario: dict, spec: dict) -> dict:
    from backend.schemas import AppSpec
    try:
        AppSpec.model_validate(spec)
        valid = True
    except Exception:  # noqa: BLE001 - any validation failure means "not valid"
        valid = False
    included = {f['catalog_id'] for f in spec.get('features', []) if f.get('status') == 'included' and f.get('catalog_id')}
    review = {f['catalog_id'] for f in spec.get('features', []) if f.get('status') == 'needs_review' and f.get('catalog_id')}
    want = set(scenario['expected_feature_ids'])
    tp = len(included & want)
    precision = tp / len(included) if included else 0.0
    recall = tp / len(want) if want else 1.0
    f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
    unsupported = [u['catalog_id'] for u in scenario['expected_unsupported'] if u.get('catalog_id')]
    return {
        'valid': valid, 'precision': round(precision, 3), 'recall': round(recall, 3), 'f1': round(f1, 3),
        'must_haves_captured': set(scenario['must_have_ids']) <= included,
        'unsupported_flagged': (all(u in review for u in unsupported) if unsupported else None),
        'missing': sorted(want - included), 'extra': sorted(included - want), 'screens': len(spec.get('screens', [])),
    }


def replay(scenario: dict, call, mode: str) -> dict:
    status, session = call('POST', '/sessions/intake', {'studio': call.studio})
    if status >= 300:
        raise RuntimeError(f'could not open a session: {status} {session}')
    sid = session['id']
    messages = ['\n'.join(scenario['messages'])] if mode == 'joined' else list(scenario['messages'])
    started = time.perf_counter()
    for round_no, text in enumerate(messages, start=1):
        status, body = call('POST', f'/sessions/{sid}/messages', {'text': text})
        if status >= 300:
            raise RuntimeError(f'message failed: {status} {body}')
        if body.get('route') == 'not_configured':
            raise NotConfigured(body.get('reply', 'no LLM provider'))
        if body.get('route') == 'generated' and body.get('spec'):
            row = {'id': scenario['id'], 'category': scenario['category'], 'brief_type': scenario['brief_type'],
                   'language': scenario['language'], 'generated': True, 'rounds_to_prototype': round_no,
                   'seconds_to_prototype': round(time.perf_counter() - started, 2)}
            row.update(score(scenario, body['spec']))
            return row
    return {'id': scenario['id'], 'category': scenario['category'], 'brief_type': scenario['brief_type'],
            'language': scenario['language'], 'generated': False, 'valid': False,
            'last_route': body.get('route'), 'last_reply': body.get('reply', '')[:200],
            'seconds': round(time.perf_counter() - started, 2)}


def summarize(rows: list[dict]) -> dict:
    gen = [r for r in rows if r['generated']]
    mean = lambda xs: round(sum(xs) / len(xs), 3) if xs else None  # noqa: E731
    times = sorted(r['seconds_to_prototype'] for r in gen)
    flagged = [r['unsupported_flagged'] for r in gen if r['unsupported_flagged'] is not None]
    return {
        'scenarios': len(rows), 'prototype_built': len(gen), 'valid_specs': sum(r['valid'] for r in rows),
        'precision': mean([r['precision'] for r in gen]), 'recall': mean([r['recall'] for r in gen]),
        'f1': mean([r['f1'] for r in gen]),
        'must_haves_captured': f"{sum(r['must_haves_captured'] for r in gen)}/{len(gen)}",
        'unsupported_flagged': f'{sum(flagged)}/{len(flagged)}',
        'seconds_to_prototype_median': round(statistics.median(times), 2) if times else None,
        'seconds_to_prototype_p90': round(times[min(len(times) - 1, int(0.9 * len(times)))], 2) if times else None,
        'rounds_to_prototype_mean': mean([r['rounds_to_prototype'] for r in gen]),
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    where = parser.add_mutually_exclusive_group()
    where.add_argument('--base-url', default='http://127.0.0.1:8000', help='running API (default)')
    where.add_argument('--in-process', action='store_true', help='call backend.main in this process')
    parser.add_argument('--mode', choices=['joined', 'sequential'], default='joined')
    parser.add_argument('--n', type=int, help='only the first n scenarios (default: all 40)')
    parser.add_argument('--ids', nargs='*', help='specific scenario ids, e.g. G001 G015')
    parser.add_argument('--out', type=Path, help='write {"summary", "rows"} as JSON')
    args = parser.parse_args(argv)

    gold = json.loads(GOLD.read_text(encoding='utf-8'))
    if len(gold) != 40:
        print(f'Gold scenarios not ready: expected 40, found {len(gold)}')
        return 2
    chosen = [s for s in gold if s['id'] in set(args.ids)] if args.ids else gold[:args.n] if args.n else gold
    try:
        call = in_process_client() if args.in_process else http_client(args.base_url)
        rows = []
        for s in chosen:
            row = replay(s, call, args.mode)
            rows.append(row)
            print(json.dumps(row, ensure_ascii=False))
    except NotConfigured as exc:
        print(f'Not run: the API has no LLM provider ({exc}). Nothing was measured.')
        return 2
    except (urllib.error.URLError, ConnectionError) as exc:
        print(f'Not run: could not reach the API ({exc}).')
        return 2
    summary = summarize(rows)
    print('\nsummary', json.dumps(summary, ensure_ascii=False))
    if args.out:
        args.out.write_text(json.dumps({'mode': args.mode, 'summary': summary, 'rows': rows}, ensure_ascii=False, indent=1),
                            encoding='utf-8')
    return 0 if summary['valid_specs'] == len(rows) else 1


if __name__ == '__main__':
    sys.exit(main())
