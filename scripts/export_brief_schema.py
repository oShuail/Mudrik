"""RE-O1: export the Brief Spec JSON Schema and the Al Narjis example for the frontend and contracts.

    python -m scripts.export_brief_schema          # writes the files
    python -m scripts.export_brief_schema --check  # fails if they are out of date (CI)
"""
import json
import sys
from pathlib import Path

from backend.real_estate.brief_schemas import BriefSpec
from backend.real_estate.data import load
from backend.real_estate.intake import build, extract

ROOT = Path(__file__).resolve().parents[1]
GOLD = ROOT / 'data/real_estate/gold/re_demo_briefs.json'
OUT = {
    ROOT / 'contracts/brief_spec.schema.json': lambda: BriefSpec.model_json_schema(),
    ROOT / 'frontend/src/lib/briefSchema.json': lambda: BriefSpec.model_json_schema(),
    ROOT / 'contracts/example_brief.json': lambda: build(extract(json.loads(GOLD.read_text(encoding='utf-8'))['briefs'][0]['message']),
                                                         load(), 'ar').model_dump(mode='json'),
}


def main(argv=None) -> int:
    check = '--check' in (argv or sys.argv[1:])
    stale = []
    for path, make in OUT.items():
        text = json.dumps(make(), ensure_ascii=False, indent=2) + '\n'
        if check:
            if not path.exists() or path.read_text(encoding='utf-8') != text:
                stale.append(str(path.relative_to(ROOT)))
        else:
            path.write_text(text, encoding='utf-8')
    BriefSpec.model_validate(json.loads((ROOT / 'contracts/example_brief.json').read_text(encoding='utf-8')))
    if stale:
        print('Out of date, run python -m scripts.export_brief_schema:', ', '.join(stale))
        return 1
    print('Brief schema and example', 'up to date' if check else 'written')
    return 0


if __name__ == '__main__':
    sys.exit(main())
