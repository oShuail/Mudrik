"""Check the villa chat's edit reader with the real LLM from your .env (a few cents: one call per AI line).

    python -m scripts.check_villa_chat            # rules + AI
    python -m scripts.check_villa_chat --rules    # rules only, no API calls

Each line shows who read the message (rules or AI), what it will change, and OK or CHECK against what a
person meant. Nothing is saved: it reads against a sample brief (Al Narjis, 600 m2, family of 7)."""
from __future__ import annotations

import json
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

from backend.real_estate import edits, intake  # noqa: E402
from backend.real_estate.data import load  # noqa: E402

# (message, the operations a person means)
CASES = [
    ('ودي المجلس يصير ثلاثين وخمسة', ['resize']),
    ('المطبخ صغير مره، ابيه ضعف حجمه', ['resize']),
    ('خل غرف العيال كل وحدة 20 متر', ['resize']),
    ('بدال الحمامين خلها اربعة', ['add']),
    ('حنا ناويين نجيب عاملة ثانية', ['add']),
    ('نقل غرفة نوم وحدة تحت عشان الوالد', ['move']),
    ('make the kids rooms a bit smaller and give the master 50', ['resize', 'resize']),
    ('وش رايك نخلي المجلس اكبر شوي والمقلط اصغر', ['resize', 'resize']),
    ('الولد الكبير بيتزوج ويبي جناح خاص فيه في الملحق', ['add']),
    ('الأرض طلعت اكبر من كذا، تقريبا 900', ['land']),
    ('ابي بيت يكفي عيالي لما يكبرون', ['clarify']),
    ('شكرا وايد', []),
    ('كم سعر المتر عندكم؟', []),
    # a few the rules read on their own (no API call)
    ('غيّر مساحة الأرض إلى 1000 متر، 25 في 40', ['land']),
    ('زيد غرفتين نوم وخل المجلس 40 متر', ['add', 'resize']),
    ('ما نبي غرفة سواق', ['remove']),
]


def main() -> int:
    use_llm = '--rules' not in sys.argv
    import os
    provider = os.getenv('MUDRIK_LLM_PROVIDER', '')
    if use_llm and not provider:
        print('No MUDRIK_LLM_PROVIDER in .env: running rules only.')
        use_llm = False
    gold = json.loads((ROOT / 'data/real_estate/gold/re_demo_briefs.json').read_text(encoding='utf-8'))['briefs']
    data = load()
    spec = intake.build(intake.extract(gold[0]['message']), data, 'ar')
    print(f"Sample brief: {gold[0]['message']}\nReader: rules{' + ' + provider if use_llm else ' only'}\n")
    good = 0
    for text, want in CASES:
        t0 = time.time()
        p = edits.parse(text, spec, data, use_llm=use_llm)
        took = time.time() - t0
        got = ['clarify'] if p.get('options') is not None else [o['op'] for o in p['ops']]
        ok = got == want
        good += ok
        who = 'AI   ' if p.get('by') == 'llm' else 'rules'
        said = p['summary_ar'] or ('(يسأل: ' + ' | '.join(o['text_ar'] for o in p.get('options') or []) + ')' if p.get('options') is not None
                                   else '(ما فهم: رد المساعدة)')
        print(f"{'OK   ' if ok else 'CHECK'} {who} {took:4.1f}s  {text}\n                     -> {said}")
    print(f'\n{good}/{len(CASES)} read as meant.')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
