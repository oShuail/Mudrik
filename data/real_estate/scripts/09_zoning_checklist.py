"""R2.16: checklist to verify every number in clean/zoning_rules.json against the PDF page.

    python data/real_estate/scripts/09_zoning_checklist.py make    # writes reports/zoning_checklist.csv
    python data/real_estate/scripts/09_zoning_checklist.py apply   # after the checker filled it in

`make` writes one row per value with the PDF and page. The checker (not the person who extracted the
rules) opens the page, types what the page says in `page_says`, and `ok` = yes or no, plus their name.
`apply` sets verified: true and verified_by on a building type only when every one of its rows is
ok = yes by someone other than the extractor; rows marked no are printed for fixing.

RE-H5 also adds the MOMAH room minimums used by clean/room_sizes.csv (RE-H1, section 5-1-4) as
building `room_minimums`, so the same session checks them. `apply` reports them but doesn't write
them anywhere: record the result in the room_sizes data card.

Run from the repository root.
"""
from __future__ import annotations

import json
import sys
from datetime import date

import pandas as pd

from common import CLEAN, REPORTS

RULES = CLEAN / 'zoning_rules.json'
ROOMS = CLEAN / 'room_sizes.csv'
ROOM_PAGE = 25  # printed page, same numbering as zoning_rules.json (PDF page 26)
CHECKLIST = REPORTS / 'zoning_checklist.csv'
EXTRACTED_BY = 'Reham'
PDF = {
    'villa': 'raw/docs/momah_residential_conditions_2024.pdf',
    'apartment_building': 'raw/docs/momah_residential_conditions_2024.pdf',
    'villa_riyadh_amanah_form': 'raw/docs/riyadh_villa_audit_form.pdf',
}
ROOM_PDF = 'raw/docs/momah_residential_conditions_2024.pdf'
SKIP = {'source', 'verified', 'verified_by', 'note', 'measured'}


def rows_for(building: str, node: dict, path: str = '', page=None) -> list[dict]:
    page = node.get('page', page)
    out = []
    for key, val in node.items():
        if key in SKIP or key == 'page' or key.endswith('_page'):
            continue
        here = f'{path}.{key}' if path else key
        if isinstance(val, dict):
            out += rows_for(building, val, here, page)
        elif val is not None:
            own_page = node.get(f'{key}_page', page)
            out.append({'building': building, 'field': here, 'value_in_json': val,
                        'pdf': PDF[building], 'page': own_page,
                        'page_says': '', 'ok': '', 'checked_by': '', 'checked_on': '', 'comment': ''})
    return out


def room_rows() -> list[dict]:
    """One row per distinct MOMAH minimum (area and width) used in room_sizes.csv, plus the corridor width."""
    rooms = pd.read_csv(ROOMS).dropna(subset=['min_m2'])
    out = []
    for (m2, w), part in rooms.groupby(['min_m2', 'min_width_m'], sort=False):
        out.append({'building': 'room_minimums', 'field': 'section 5-1-4 min area and width for ' + ', '.join(part['room']),
                    'value_in_json': f'{m2:g} m2, width {w:g} m', 'pdf': ROOM_PDF, 'page': ROOM_PAGE,
                    'page_says': '', 'ok': '', 'checked_by': '', 'checked_on': '', 'comment': ''})
    out.append({'building': 'room_minimums', 'field': 'section 5-1-4 min width of internal corridors',
                'value_in_json': '0.90 m', 'pdf': ROOM_PDF, 'page': ROOM_PAGE,
                'page_says': '', 'ok': '', 'checked_by': '', 'checked_on': '', 'comment': ''})
    return out


def cmd_make() -> None:
    if CHECKLIST.exists():
        old = pd.read_csv(CHECKLIST, dtype=str, encoding='utf-8-sig').fillna('')
        if (old['ok'].str.strip() != '').any() or (old['checked_by'].str.strip() != '').any():
            sys.exit(f'{CHECKLIST} already has checks filled in; not overwriting it.')
    rules = json.loads(RULES.read_text(encoding='utf-8'))
    rows = [r for b in PDF for r in rows_for(b, rules[b])] + room_rows()
    df = pd.DataFrame(rows)
    df['page'] = df['page'].astype('Int64')
    df.insert(0, 'row', range(1, len(df) + 1))
    df.to_csv(CHECKLIST, index=False, lineterminator='\n', encoding='utf-8-sig')  # BOM so Excel shows Arabic
    print(f'{len(df)} values to check -> {CHECKLIST}')
    print(df.groupby('building').size().to_dict())


def cmd_apply() -> None:
    df = pd.read_csv(CHECKLIST, dtype=str, encoding='utf-8-sig').fillna('')
    rules = json.loads(RULES.read_text(encoding='utf-8'))
    changed = False
    for b, part in df.groupby('building'):
        own = part['checked_by'].str.strip().str.lower() == EXTRACTED_BY.lower()
        if own.any():
            print(f'{b}: {own.sum()} rows checked by the extractor; a second person must check them')
        bad = part[part['ok'].str.lower() == 'no']
        open_rows = part[~part['ok'].str.lower().isin(['yes', 'no'])]
        for _, r in bad.iterrows():
            print(f"{b}: row {r['row']} {r['field']}: json {r['value_in_json']!r}, page {r['page']} says {r['page_says']!r}")
        if b == 'room_minimums':
            done = bad.empty and open_rows.empty and not own.any()
            print(f'{b}: {"all " + str(len(part)) + " rows ok" if done else "not verified"} '
                  '(not stored in a JSON: write the result in the room_sizes data card)')
            continue
        if bad.empty and open_rows.empty and not own.any():
            names = sorted(set(part['checked_by'].str.strip()) - {''})
            rules[b]['verified'] = True
            rules[b]['verified_by'] = ', '.join(names)
            rules[b]['verified_on'] = str(date.today())
            changed = True
            print(f'{b}: all {len(part)} rows ok -> verified by {", ".join(names)}')
        else:
            print(f'{b}: not verified ({len(bad)} wrong, {len(open_rows)} not checked yet)')
    if changed:
        RULES.write_text(json.dumps(rules, ensure_ascii=False, indent=2) + '\n', encoding='utf-8', newline='\n')
        print('zoning_rules.json updated: refresh its line in clean_checksums.txt (sha256sum).')


if __name__ == '__main__':
    {'make': cmd_make, 'apply': cmd_apply}.get(sys.argv[1] if len(sys.argv) > 1 else '', lambda: print(__doc__))()
