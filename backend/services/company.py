"""6.2 company onboarding: catalog (with CSV import), rates, past projects and settings per company.

In memory like the session store (Postgres draft: backend/db/002_company.sql). One company is seeded
from data/demo_company/ (invented demo data, see its README). Every company has a ``sectors`` list so
real estate developers use the same dashboard later (real estate plan R6.1).
"""
from __future__ import annotations

import csv
import io
import json
import threading
from copy import deepcopy
from pathlib import Path

from pydantic import ValidationError

from backend.schemas import CatalogRow, CompanyProfile, PastProject, RateRow

ROOT = Path(__file__).resolve().parents[2]
DEMO = ROOT / 'data' / 'demo_company'
SECTORS = ('app_maker', 'real_estate')
CATALOG_COLUMNS = ['id', 'name', 'category', 'description', 'platforms', 'effort_hours_min',
                   'effort_hours_max', 'requires', 'variant_group', 'status', 'notes']
MAX_CSV_BYTES = 1_000_000


class CatalogImportError(ValueError):
    """422 with one message per bad row; nothing is imported when any row is bad."""

    def __init__(self, errors: list[str]):
        super().__init__('; '.join(errors[:5]))
        self.errors = errors


def _read_catalog_csv(text: str) -> list[dict]:
    rows = list(csv.DictReader(io.StringIO(text)))
    for r in rows:
        r['requires'] = json.loads(r['requires'] or '[]')
        r['platforms'] = json.loads(r['platforms'] or '[]')
        r['variant_group'] = r['variant_group'] or None
    return rows


def parse_catalog_csv(raw: bytes) -> list[dict]:
    """Validate a catalog CSV against ``CatalogRow`` (same format as data/demo_company/catalog.csv)."""
    if len(raw) > MAX_CSV_BYTES:
        raise CatalogImportError(['File is larger than 1 MB'])
    try:
        text = raw.decode('utf-8-sig')
    except UnicodeDecodeError:
        raise CatalogImportError(['Save the file as UTF-8 CSV']) from None
    reader = csv.DictReader(io.StringIO(text))
    missing = [c for c in ('id', 'name', 'category', 'platforms', 'effort_hours_min', 'effort_hours_max', 'status')
               if c not in (reader.fieldnames or [])]
    if missing:
        raise CatalogImportError([f'Missing columns: {", ".join(missing)}'])
    errors, rows, seen = [], [], set()
    for line, r in enumerate(reader, start=2):
        try:
            data = {k: (r.get(k) or '').strip() for k in CATALOG_COLUMNS}
            data['platforms'] = json.loads(data['platforms'] or '[]')
            data['requires'] = json.loads(data['requires'] or '[]')
            data['variant_group'] = data['variant_group'] or None
            row = CatalogRow.model_validate(data).model_dump()
        except (ValidationError, json.JSONDecodeError) as exc:
            first = exc.errors()[0] if isinstance(exc, ValidationError) else {'loc': ('platforms/requires',), 'msg': 'not a JSON list'}
            errors.append(f'Row {line}: {".".join(map(str, first["loc"]))} {first["msg"]}')
            continue
        if row['id'] in seen:
            errors.append(f'Row {line}: duplicate id {row["id"]}')
        seen.add(row['id'])
        rows.append(row)
    for r in rows:
        unknown = [d for d in r['requires'] if d not in seen]
        if unknown:
            errors.append(f'{r["id"]}: requires unknown ids {", ".join(unknown)}')
    if not rows and not errors:
        errors.append('The file has no rows')
    if errors:
        raise CatalogImportError(errors)
    return rows


def similar_projects(feature_ids: list[str], projects: list[dict], limit: int = 3) -> list[dict]:
    """Past projects ranked by feature overlap (Jaccard). A plain rule, not a trained model."""
    mine = set(feature_ids)
    scored = []
    for p in projects:
        theirs = set(p['features'])
        union = mine | theirs
        score = len(mine & theirs) / len(union) if union else 0.0
        if score > 0:
            scored.append({'id': p['id'], 'title': p['title'], 'category': p['category'],
                           'overlap': round(score, 2), 'shared_features': sorted(mine & theirs),
                           'actual_hours': p.get('actual_hours'), 'duration_weeks': p.get('duration_weeks'),
                           'demo_data': p.get('demo_data', True)})
    return sorted(scored, key=lambda x: -x['overlap'])[:limit]


class CompanyStore:
    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._companies: dict[str, dict] = {}
        self._seed_demo()

    def _seed_demo(self) -> None:
        profile = CompanyProfile.model_validate(json.loads((DEMO / 'company.json').read_text(encoding='utf-8')))
        with open(DEMO / 'rates.csv', encoding='utf-8', newline='') as f:
            rates = [RateRow.model_validate(r).model_dump() for r in csv.DictReader(f)]
        projects = [PastProject.model_validate(p).model_dump()
                    for p in json.loads((DEMO / 'past_projects.json').read_text(encoding='utf-8'))]
        catalog = _read_catalog_csv((DEMO / 'catalog.csv').read_text(encoding='utf-8'))
        self._companies['demo-studio'] = {
            'id': 'demo-studio', 'sectors': ['app_maker'], 'profile': profile.model_dump(),
            'catalog': catalog, 'catalog_source': 'data/demo_company/catalog.csv (demo data)',
            'rates': rates, 'past_projects': projects}

    def ids(self) -> list[str]:
        return list(self._companies)

    def get(self, company_id: str) -> dict:
        with self._lock:
            if company_id not in self._companies:
                raise KeyError(company_id)
            return deepcopy(self._companies[company_id])

    def default_for(self, sector: str) -> str:
        """The company a client's proposal goes to. One demo company per sector for now."""
        for cid, c in self._companies.items():
            if sector in c['sectors']:
                return cid
        raise KeyError(f'No company accepts {sector} proposals yet')

    def mean_rate(self, company_id: str) -> float:
        rates = self.get(company_id)['rates']
        return sum(r['hourly_rate_sar'] for r in rates) / len(rates)

    def import_catalog(self, company_id: str, raw: bytes, filename: str) -> dict:
        rows = parse_catalog_csv(raw)
        with self._lock:
            company = self._companies[company_id]
            company['catalog'] = rows
            company['catalog_source'] = f'imported: {filename}'
        return {'imported': len(rows), 'source': f'imported: {filename}'}

    def set_rates(self, company_id: str, rates: list[dict]) -> list[dict]:
        checked = [RateRow.model_validate(r).model_dump() for r in rates]
        if not checked:
            raise ValueError('Add at least one role')
        with self._lock:
            self._companies[company_id]['rates'] = checked
        return checked
