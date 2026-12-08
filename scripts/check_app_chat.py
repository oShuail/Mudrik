"""Check the App Maker chat end to end with the real LLM from your .env (a few cents: about 8 calls).

    python -m scripts.check_app_chat            # gold scenario G001 (a coffee shop, Arabic)
    python -m scripts.check_app_chat G015       # another gold scenario

It sends the scenario's messages like a client would (answering the assistant's questions with the next
message), prints how the request was organised (features by priority with their names, screens, open
questions), then sends typical edits and prints the route and reply for each. Nothing is saved: it runs on an
in-memory store with the sample catalog. The change classifier builds itself if this machine has no weights.
For precision and recall over many scenarios use scripts/chat_to_spec_gold.py."""
from __future__ import annotations

import json
import os
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
for stream in (sys.stdout, sys.stderr):
    try:
        stream.reconfigure(encoding='utf-8')      # Windows terminals: print Arabic
    except AttributeError:
        pass

class _Tee:
    """--out FILE: also write everything printed to FILE as UTF-8 (Windows terminals garble redirected Arabic)."""
    def __init__(self, *streams):
        self.streams = streams

    def write(self, s):
        for st in self.streams:
            st.write(s)
        return len(s)

    def flush(self):
        for st in self.streams:
            st.flush()


if '--out' in sys.argv:
    _i = sys.argv.index('--out')
    _path = Path(sys.argv[_i + 1])
    del sys.argv[_i:_i + 2]
    _path.parent.mkdir(parents=True, exist_ok=True)
    sys.stdout = _Tee(sys.stdout, open(_path, 'w', encoding='utf-8'))

from backend.settings import load_env_file  # noqa: E402

load_env_file()

from backend import orchestrator  # noqa: E402
from backend.repository import InMemoryRepository  # noqa: E402
from backend.schemas import MessageIn  # noqa: E402
from backend.services.llm import get_llm  # noqa: E402

EDITS = [  # (message, the route a person would expect)
    ('خل اللون كحلي', 'patch'),
    ('ابي اضيف نقاط ولاء للعملاء', 'impact_pending'),
    ('كم التكلفة الحين؟', 'answer'),
    ('مو عاجبني', 'diagnosis'),
]
RANK = {'must': 0, 'should': 1, 'could': 2}


def main() -> int:
    if not os.getenv('MUDRIK_LLM_PROVIDER'):
        print('No MUDRIK_LLM_PROVIDER in .env: this check needs the real model.')
        return 1
    gid = sys.argv[1] if len(sys.argv) > 1 else 'G001'
    gold = next(g for g in json.loads((ROOT / 'data/gold_scenarios.json').read_text(encoding='utf-8')) if g['id'] == gid)
    repo = InMemoryRepository()
    sid = repo.create(None, mode='live')['id']
    print(f'Scenario {gid} ({gold["category"]}, {gold["language"]}), provider {os.environ["MUDRIK_LLM_PROVIDER"]}\n')
    for text in gold['messages']:
        t0 = time.time()
        r = orchestrator.handle_message(repo, sid, MessageIn(text=text), get_llm)
        print(f'client:  {text}\nmudrik:  [{r.route}, {time.time() - t0:.1f}s] {r.reply}\n')
        if r.spec:
            break
    if not r.spec:
        print('No prototype after the scenario messages.')
        return 1
    spec = r.spec.model_dump(mode='json')
    expected = set(gold.get('expected_feature_ids') or [])
    got = {f['catalog_id'] for f in spec['features'] if f['source'] == 'client' and f.get('catalog_id')}
    print('Features (most important first):')
    for f in sorted(spec['features'], key=lambda f: (RANK[f['priority']], f['source'] == 'dependency')):
        mark = '' if not expected or f['source'] != 'client' else ('  (expected)' if f.get('catalog_id') in expected else '  (extra)')
        print(f"  {f['priority']:6} {f['status']:12} {f.get('title') or f.get('catalog_id')}"
              f"{'  [needed by another]' if f['source'] == 'dependency' else ''}{mark}")
    if expected:
        print(f'  missed from the gold list: {sorted(expected - got) or "none"}')
    print('Screens:', ', '.join(s['title'] for s in spec['screens']))
    print('Open questions:', *spec['open_questions'], sep='\n  ')
    print('\nEdits:')
    good = 0
    for text, want in EDITS:
        t0 = time.time()
        r = orchestrator.handle_message(repo, sid, MessageIn(text=text), get_llm)
        ok = r.route == want
        good += ok
        print(f"{'OK   ' if ok else 'CHECK'} [{r.route}, {time.time() - t0:.1f}s] {text}\n      -> {r.reply}"
              + (f"\n      choices: {r.choices}" if r.choices else ''))
        if r.pending:                                  # leave the impact card for the next edit
            print(f"      impact card: {json.dumps(r.pending['details'].get('added_features'), ensure_ascii=False)}")
            repo.decide(sid, r.pending['kind'], r.pending['id'], r.version, False)
        if r.state == 'diagnosing':
            orchestrator.handle_message(repo, sid, MessageIn(text='إلغاء'), get_llm)
    print(f'\n{good}/{len(EDITS)} edits routed as expected.')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
