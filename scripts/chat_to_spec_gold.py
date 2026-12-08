r"""3.3 acceptance: run gold scenarios through the configured LLM and check the specs.

    # PowerShell, from the repo root, key set locally only (never committed):
    $env:MUDRIK_LLM_PROVIDER='anthropic'; $env:ANTHROPIC_API_KEY='...'
    .venv\Scripts\python -m scripts.chat_to_spec_gold --n 10 --out gold_run.json

    # Local Qwen through Ollama (free, no key): `ollama pull qwen3:8b` first
    $env:MUDRIK_LLM_PROVIDER='qwen'
    .venv\Scripts\python -m scripts.chat_to_spec_gold --n 10 --out gold_run_qwen.json

Done when: 10 gold scenarios produce valid specs. Also reports feature precision/recall against
expected_feature_ids (client-requested catalog features only) and latency. Run it once per
provider with a different --out file to compare them. Anthropic and hosted Qwen are paid APIs.
"""
import argparse
import json
import sys
import time
from pathlib import Path

from backend.settings import load_env_file

load_env_file()   # the provider and key from .env, like the API

from backend.services.llm import LLMNotConfigured, get_llm  # noqa: E402
from backend.services.spec_builder import SpecBuildError, build_spec, load_catalog  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument('--n', type=int, default=10, help='number of scenarios (default 10)')
    parser.add_argument('--ids', nargs='*', help='specific scenario ids, e.g. G001 G015')
    parser.add_argument('--out', type=Path, help='write per-scenario results as JSON')
    args = parser.parse_args()
    try:
        llm = get_llm()
    except LLMNotConfigured as exc:
        print(f'Not run: {exc}')
        return 2
    gold = json.loads((ROOT / 'data' / 'gold_scenarios.json').read_text(encoding='utf-8'))
    # Spread the default sample over categories and brief types instead of taking the first n.
    chosen = [s for s in gold if s['id'] in set(args.ids)] if args.ids else gold[::max(1, len(gold) // args.n)][:args.n]
    catalog = load_catalog()
    rows, valid = [], 0
    for s in chosen:
        started = time.perf_counter()
        try:
            spec = build_spec([{'role': 'client', 'text': t} for t in s['messages']], catalog, llm)
            got = {f['catalog_id'] for f in spec['features'] if f['source'] == 'client' and f['status'] == 'included'}
            want = set(s['expected_feature_ids'])
            tp = len(got & want)
            precision, recall = (tp / len(got) if got else 0.0), (tp / len(want) if want else 1.0)
            row = {'id': s['id'], 'valid': True, 'precision': round(precision, 3), 'recall': round(recall, 3),
                   'missing': sorted(want - got), 'extra': sorted(got - want), 'screens': len(spec['screens'])}
            valid += 1
        except SpecBuildError as exc:
            row = {'id': s['id'], 'valid': False, 'error': str(exc)}
        row['seconds'] = round(time.perf_counter() - started, 2)
        rows.append(row)
        print(json.dumps(row, ensure_ascii=False))
    scored = [r for r in rows if r['valid']]
    p = sum(r['precision'] for r in scored) / len(scored) if scored else 0.0
    r = sum(r['recall'] for r in scored) / len(scored) if scored else 0.0
    f1 = 2 * p * r / (p + r) if p + r else 0.0
    print(f'\nprovider={llm.name} valid={valid}/{len(rows)} precision={p:.3f} recall={r:.3f} F1={f1:.3f}')
    if args.out:
        args.out.write_text(json.dumps(rows, ensure_ascii=False, indent=1), encoding='utf-8')
    return 0 if valid == len(rows) else 1


if __name__ == '__main__':
    sys.exit(main())
