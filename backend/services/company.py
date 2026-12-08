"""6.2 studio onboarding: catalog (with CSV import), rates, past projects and settings per studio,
stored in the database (backend/db/schema.py).

Studios are created by the Mudrik team (``python -m scripts.create_studio``). A new studio starts
from the sample catalog, rates and past projects in data/demo_company/ (invented, labelled "sample"
everywhere), which it edits or replaces with its own. Every studio has ``sectors`` so real estate
developers use the same dashboard later (real estate plan R6.1).
"""
from __future__ import annotations

import csv
import io
import json
import re
import threading
from copy import deepcopy
from datetime import datetime, timezone
from pathlib import Path

from pydantic import ValidationError

from sqlalchemy import delete, func, insert, select, update

from backend.db import schema as db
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


class Catalog(list):
    """A studio's catalog rows plus its mean hourly rate and its written context (what it can and
    cannot do), so the scope rules price with the rate and the chat prompt can include the context."""

    def __init__(self, rows, rate: float | None, context: str = ''):
        super().__init__(rows)
        self.rate = rate
        self.context = context


class UnknownCompany(KeyError):
    """404: no studio with this id or link."""


SLUG = re.compile(r'^[a-z0-9][a-z0-9-]{1,62}$')
SAMPLE_SOURCE = 'Sample catalog (data/demo_company): edit it or import your own CSV'
OPEN_SECTORS = ('app_maker', 'real_estate')  # real_estate: engineering design offices (backend/real_estate)
FEE_METHODS = ('percent_of_build', 'per_m2')
STATUSES = ('pending', 'approved', 'rejected')
CONTEXT_LIMITS = {'summary': 2000, 'notes': 2000}
EMPTY_CONTEXT = {'summary': '', 'can_do': [], 'cannot_do': [], 'notes': ''}


def clean_context(ctx: dict) -> dict:
    """What a company can and cannot do, in its own words: a summary, two lists and notes."""
    out = dict(EMPTY_CONTEXT)
    for key, limit in CONTEXT_LIMITS.items():
        value = str(ctx.get(key) or '').strip()
        if len(value) > limit:
            raise ValueError(f'{key}: at most {limit} characters')
        out[key] = value
    for key in ('can_do', 'cannot_do'):
        items = [str(x).strip() for x in (ctx.get(key) or []) if str(x).strip()]
        if len(items) > 80 or any(len(x) > 300 for x in items):
            raise ValueError(f'{key}: at most 80 lines of 300 characters')
        out[key] = items
    return out


def clean_settings(raw: dict) -> dict:
    """Design office settings (RE-O3, RE-O5). The design fee is the office's own number: a % of the build
    cost or SAR per m2; None until the office sets it."""
    fee = raw.get('design_fee') or None
    if fee:
        method, rate = fee.get('method'), fee.get('rate')
        if method not in FEE_METHODS or not isinstance(rate, (int, float)) or not (0 < rate <= (30 if method == 'percent_of_build' else 2000)):
            raise ValueError('Design fee: a method (percent_of_build or per_m2) and a positive rate')
        fee = {'method': method, 'rate': float(rate)}
    services = str(raw.get('services') or '').strip()[:1000]
    return {'design_fee': fee, 'services': services}


def context_text(company: dict) -> str:
    """The company context as plain text for the chat prompt (empty when the company wrote none)."""
    ctx = company.get('context') or {}
    if not any(ctx.get(k) for k in ('summary', 'can_do', 'cannot_do', 'notes')):
        return ''
    parts = [f"Studio: {company['name']}"]
    if ctx.get('summary'):
        parts.append(f"About: {ctx['summary']}")
    if ctx.get('can_do'):
        parts.append('Can build:\n' + '\n'.join(f'- {x}' for x in ctx['can_do']))
    if ctx.get('cannot_do'):
        parts.append('Does not build:\n' + '\n'.join(f'- {x}' for x in ctx['cannot_do']))
    if ctx.get('notes'):
        parts.append(f"Notes: {ctx['notes']}")
    past = [p for p in company.get('past_projects') or [] if p.get('title')][:8]
    if past:  # the studio's own work, so the chat can say "like the X app we built"
        parts.append('Past work:\n' + '\n'.join(f"- {p['title']} ({p['category']}, {len(p['features'])} features)" for p in past))
    return '\n'.join(parts)


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


class CompanyStore:
    def __init__(self, engine) -> None:
        self.engine = engine
        self._lock = threading.RLock()
        self._cache: dict[str, dict] = {}  # one API process owns writes; every write below clears it

    def _changed(self, company_id: str) -> None:
        self._cache.pop(company_id, None)

    # ---- create (team only, through scripts/create_studio.py) ---------------------------------
    def create_company(self, name: str, slug: str, sector: str = 'app_maker', status: str = 'approved',
                       application: dict | None = None, context: dict | None = None) -> str:
        """A new company with exactly one sector. An app development company starts from the sample
        catalog, rates and past projects; a design office (real_estate) starts with no design fee set
        (it enters its own). Companies made by the team start approved; applications start pending."""
        slug = slug.strip().lower()
        if not SLUG.match(slug):
            raise ValueError('Link name: 2 to 63 lowercase letters, digits or dashes')
        if not name.strip():
            raise ValueError('Company name is required')
        if sector not in SECTORS:
            raise ValueError(f'Sector must be one of {SECTORS}')
        if sector not in OPEN_SECTORS:
            raise ValueError(f'{sector} companies are not open yet')
        if status not in STATUSES:
            raise ValueError(f'Status must be one of {STATUSES}')
        context = clean_context(context or {})
        profile = CompanyProfile.model_validate(json.loads((DEMO / 'company.json').read_text(encoding='utf-8')))
        profile = profile.model_copy(update={'name': name.strip()}).model_dump()
        with open(DEMO / 'rates.csv', encoding='utf-8', newline='') as f:
            rates_rows = [RateRow.model_validate(r).model_dump() for r in csv.DictReader(f)]
        projects = [PastProject.model_validate(p).model_dump()
                    for p in json.loads((DEMO / 'past_projects.json').read_text(encoding='utf-8'))]
        catalog = [CatalogRow.model_validate(r).model_dump()
                   for r in _read_catalog_csv((DEMO / 'catalog.csv').read_text(encoding='utf-8'))]
        with self._lock, self.engine.begin() as conn:
            if conn.execute(select(db.companies.c.id).where(db.companies.c.slug == slug)).first():
                raise ValueError(f'A studio with the link name {slug} already exists')
            app = sector == 'app_maker'
            conn.execute(insert(db.companies).values(
                id=slug, slug=slug, name=name.strip(), sectors=[sector], sector=sector, status=status,
                context=context, application=application or {}, review=None, settings={},
                profile=profile, catalog_source=SAMPLE_SOURCE if app else '', created_at=_now()))
            if app:
                self._write_catalog(conn, slug, catalog)
                self._write_rates(conn, slug, rates_rows)
                for i, p in enumerate(projects):
                    conn.execute(insert(db.past_projects).values(company_id=slug, id=p['id'], position=i, project=p))
        return slug

    @staticmethod
    def _sample_catalog() -> list[dict]:
        return [CatalogRow.model_validate(r).model_dump()
                for r in _read_catalog_csv((DEMO / 'catalog.csv').read_text(encoding='utf-8'))]

    @staticmethod
    def _write_catalog(conn, cid, rows):
        conn.execute(delete(db.catalog_rows).where(db.catalog_rows.c.company_id == cid))
        for i, r in enumerate(rows):
            conn.execute(insert(db.catalog_rows).values(company_id=cid, id=r['id'], position=i, row=r))

    @staticmethod
    def _write_rates(conn, cid, rows):
        conn.execute(delete(db.rates).where(db.rates.c.company_id == cid))
        for i, r in enumerate(rows):
            conn.execute(insert(db.rates).values(company_id=cid, role=r['role'], position=i,
                                                 hourly_rate_sar=r['hourly_rate_sar']))

    # ---- read ---------------------------------------------------------------------------------
    def ids(self) -> list[str]:
        with self.engine.connect() as conn:
            return list(conn.execute(select(db.companies.c.id).order_by(db.companies.c.created_at)).scalars())

    def get(self, company_id: str) -> dict:
        if company_id in self._cache:
            return deepcopy(self._cache[company_id])
        with self.engine.connect() as conn:
            row = conn.execute(select(db.companies).where(db.companies.c.id == company_id)).mappings().first()
            if row is None:
                raise UnknownCompany(company_id)
            cat = conn.execute(select(db.catalog_rows.c.row).where(db.catalog_rows.c.company_id == company_id)
                               .order_by(db.catalog_rows.c.position)).scalars().all()
            rts = conn.execute(select(db.rates.c.role, db.rates.c.hourly_rate_sar)
                               .where(db.rates.c.company_id == company_id).order_by(db.rates.c.position)).mappings().all()
            past = conn.execute(select(db.past_projects.c.project).where(db.past_projects.c.company_id == company_id)
                                .order_by(db.past_projects.c.position)).scalars().all()
        sector = row['sector'] or (list(row['sectors']) or ['app_maker'])[0]
        company = {'id': row['id'], 'slug': row['slug'], 'name': row['name'], 'sector': sector, 'sectors': [sector],
                   'status': row['status'] or 'approved', 'context': {**EMPTY_CONTEXT, **dict(row['context'] or {})},
                   'application': dict(row['application'] or {}), 'review': row['review'],
                   'settings': clean_settings(row['settings'] or {}), 'created_at': row['created_at'],
                   'profile': dict(row['profile']), 'catalog': [dict(c) for c in cat],
                   'catalog_source': row['catalog_source'], 'rates': [dict(r) for r in rts],
                   'past_projects': [dict(p) for p in past]}
        self._cache[company_id] = company
        return deepcopy(company)

    def by_slug(self, slug: str, open_only: bool = False) -> dict:
        """``open_only``: only an accepted company in an open sector (what clients may work with)."""
        with self.engine.connect() as conn:
            cid = conn.execute(select(db.companies.c.id).where(db.companies.c.slug == slug.lower())).scalar()
        if cid is None:
            raise UnknownCompany(slug)
        c = self.get(cid)
        if open_only and not self.is_open(c):
            raise UnknownCompany(slug)
        return c

    @staticmethod
    def is_open(c: dict) -> bool:
        return c['status'] == 'approved' and c['sector'] in OPEN_SECTORS

    def public_list(self) -> list[dict]:
        """Companies a client can start a project with: accepted, in an open sector."""
        out = []
        for cid in self.ids():
            c = self.get(cid)
            if self.is_open(c):
                out.append({'slug': c['slug'], 'name': c['name'], 'sector': c['sector'],
                            'summary': c['context'].get('summary', '')})
        return sorted(out, key=lambda x: x['name'])

    def list_all(self, status: str | None = None) -> list[dict]:
        """Every company, for the Mudrik admin dashboard."""
        rows = []
        for cid in self.ids():
            c = self.get(cid)
            if status and c['status'] != status:
                continue
            rows.append({k: c[k] for k in ('id', 'slug', 'name', 'sector', 'status', 'created_at', 'review',
                                             'application')} | {'catalog_count': len(c['catalog']),
                                                                'has_context': any(c['context'].values())})
        return sorted(rows, key=lambda r: r['created_at'], reverse=True)

    def decide(self, company_id: str, decision: str, reason: str, by: str) -> dict:
        """Mudrik admin: accept or reject a company. Rejected companies disappear for clients."""
        if decision not in ('approve', 'reject'):
            raise ValueError('Decision is approve or reject')
        if decision == 'reject' and not reason.strip():
            raise ValueError('Give the company a reason for rejecting')
        self.get(company_id)  # 404 when unknown
        review = {'decision': decision, 'reason': reason.strip(), 'by': by, 'at': _now()}
        with self._lock, self.engine.begin() as conn:
            conn.execute(update(db.companies).where(db.companies.c.id == company_id).values(
                status='approved' if decision == 'approve' else 'rejected', review=review))
        self._changed(company_id)
        return self.get(company_id)

    def delete_unused(self, company_id: str) -> None:
        """Undo a company whose application failed before any account or project used it."""
        with self._lock, self.engine.begin() as conn:
            for t in (db.catalog_rows, db.rates, db.past_projects):
                conn.execute(delete(t).where(t.c.company_id == company_id))
            conn.execute(delete(db.companies).where(db.companies.c.id == company_id))
        self._changed(company_id)

    def set_settings(self, company_id: str, settings: dict) -> dict:
        """A design office's own settings: its design fee (method and rate) and the services it offers."""
        clean = clean_settings(settings)
        with self._lock, self.engine.begin() as conn:
            conn.execute(update(db.companies).where(db.companies.c.id == company_id).values(settings=clean))
        self._changed(company_id)
        return clean

    def set_context(self, company_id: str, ctx: dict) -> dict:
        context = clean_context(ctx)
        with self._lock, self.engine.begin() as conn:
            conn.execute(update(db.companies).where(db.companies.c.id == company_id).values(context=context))
        self._changed(company_id)
        return context

    def mean_rate(self, company_id: str) -> float:
        rates = self.get(company_id)['rates']
        if not rates:
            raise ValueError('This studio has no hourly rates yet')
        return sum(r['hourly_rate_sar'] for r in rates) / len(rates)

    def catalog_for(self, company_id: str) -> Catalog:
        c = self.get(company_id)
        rate = sum(r['hourly_rate_sar'] for r in c['rates']) / len(c['rates']) if c['rates'] else None
        return Catalog(c['catalog'], rate, context_text(c))

    # ---- onboarding (studio admin) -------------------------------------------------------------
    def import_catalog(self, company_id: str, raw: bytes, filename: str) -> dict:
        rows = parse_catalog_csv(raw)
        source = f'Imported from {filename[:120]}'
        with self._lock, self.engine.begin() as conn:
            self._write_catalog(conn, company_id, rows)
            conn.execute(update(db.companies).where(db.companies.c.id == company_id).values(catalog_source=source))
        self._changed(company_id)
        return {'imported': len(rows), 'source': source}

    def set_rates(self, company_id: str, rates: list[dict]) -> list[dict]:
        checked = [RateRow.model_validate(r).model_dump() for r in rates]
        if not checked:
            raise ValueError('Add at least one role')
        if len({r['role'] for r in checked}) != len(checked):
            raise ValueError('Each role once')
        with self._lock, self.engine.begin() as conn:
            self._write_rates(conn, company_id, checked)
        self._changed(company_id)
        return checked

    def set_profile(self, company_id: str, changes: dict) -> dict:
        current = self.get(company_id)['profile']
        profile = CompanyProfile.model_validate({**current, **changes, 'demo_data': False}).model_dump()
        with self._lock, self.engine.begin() as conn:
            conn.execute(update(db.companies).where(db.companies.c.id == company_id).values(profile=profile))
        self._changed(company_id)
        return profile

    def add_past_project(self, company_id: str, project: dict) -> dict:
        p = PastProject.model_validate({**project, 'demo_data': False}).model_dump()
        with self._lock, self.engine.begin() as conn:
            if conn.execute(select(db.past_projects.c.id).where(db.past_projects.c.company_id == company_id,
                                                                db.past_projects.c.id == p['id'])).first():
                raise ValueError(f"A past project with id {p['id']} already exists")
            last = conn.execute(select(func.max(db.past_projects.c.position))
                                .where(db.past_projects.c.company_id == company_id)).scalar()
            conn.execute(insert(db.past_projects).values(company_id=company_id, id=p['id'],
                                                         position=(last or 0) + 1, project=p))
        self._changed(company_id)
        return p

    def remove_past_project(self, company_id: str, project_id: str) -> None:
        with self._lock, self.engine.begin() as conn:
            gone = conn.execute(delete(db.past_projects).where(db.past_projects.c.company_id == company_id,
                                                               db.past_projects.c.id == project_id)).rowcount
        self._changed(company_id)
        if not gone:
            raise UnknownCompany(project_id)
