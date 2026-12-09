"""A company's clients and its own work (portfolio).

Clients: everyone who started a project with the company (through its link or the company list), with
their projects. The company can end a client's access when the work is done: the client still sees the
projects, but cannot change them, send them again or start a new one with this company. It can give
access back at any time. This is the company's record only; nothing is deleted.

Portfolio: a design office's own villas (style, floors, areas, district, an optional photo). Clients
see them on the office's start page; the brief uses them for the default look and for "similar work
from the office". App studios show their past projects (``past_projects``) as their work instead.
"""
from __future__ import annotations

import re
import threading
from collections import Counter
from datetime import datetime, timezone
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import and_, delete, func, insert, select, update

from backend.db import schema as db

ACCESS = ('active', 'ended')
STYLES = ('modern', 'najdi', 'classic')
IMAGE_TYPES = {'image/png', 'image/jpeg', 'image/webp'}
MAX_IMAGE_BYTES = 3_000_000
ID = re.compile(r'^[a-z0-9][a-z0-9-]{0,62}$')


class AccessEnded(PermissionError):
    """403: the company ended this client's access."""


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


class VillaWork(BaseModel):
    """One villa the office designed. Areas in m2, cost in SAR (the office's own numbers)."""
    model_config = ConfigDict(extra='forbid')
    id: str = Field(default='', max_length=64)
    title: str = Field(min_length=1, max_length=120)
    district: str = Field(default='', max_length=60)
    city: str = Field(default='الرياض', max_length=40)
    year: int | None = Field(default=None, ge=1980, le=2100)
    status: Literal['completed', 'under_construction', 'design'] = 'completed'
    style: Literal['modern', 'najdi', 'classic']
    floors: int = Field(ge=1, le=4)
    plot_area_m2: float | None = Field(default=None, gt=0, le=20000)
    built_area_m2: float = Field(gt=0, le=10000)
    bedrooms: int | None = Field(default=None, ge=0, le=20)
    extras: list[str] = Field(default_factory=list, max_length=12)
    build_cost_sar: float | None = Field(default=None, gt=0)
    description: str = Field(default='', max_length=600)
    demo_data: bool = False


def similar_works(works: list[dict], style: str | None, built_area: float | None, floors: int | None,
                  limit: int = 3) -> list[dict]:
    """The office's villas closest to a brief: same look first, then area and floors. A plain rule."""
    def score(w: dict) -> float:
        s = 0.0
        if style and w['style'] == style:
            s += 2
        if built_area:
            s += max(0.0, 1 - abs(w['built_area_m2'] - built_area) / max(built_area, 1))
        if floors and w['floors'] == floors:
            s += 0.5
        return s
    ranked = sorted(works, key=lambda w: -score(w))
    return [w for w in ranked if score(w) > 0][:limit]


def main_style(works: list[dict]) -> str | None:
    """The look the office designs most, or None without a portfolio."""
    counts = Counter(w['style'] for w in works if w.get('style') in STYLES)
    return counts.most_common(1)[0][0] if counts else None


class ClientBook:
    def __init__(self, engine) -> None:
        self.engine = engine
        self._lock = threading.RLock()

    # ---- clients ------------------------------------------------------------------------------
    def access(self, company_id: str | None, client_id: str | None) -> str:
        if not company_id or not client_id:
            return 'active'
        with self.engine.connect() as conn:
            v = conn.execute(select(db.company_clients.c.access).where(
                db.company_clients.c.company_id == company_id, db.company_clients.c.client_id == client_id)).scalar()
        return v or 'active'

    def check(self, company_id: str | None, client_id: str | None) -> None:
        if self.access(company_id, client_id) == 'ended':
            raise AccessEnded('The company closed this project for changes. You can still view it; '
                              'contact the company to open it again.')

    def ended_for(self, client_id: str) -> set[str]:
        """Companies that ended this client's access."""
        with self.engine.connect() as conn:
            return set(conn.execute(select(db.company_clients.c.company_id).where(
                db.company_clients.c.client_id == client_id, db.company_clients.c.access == 'ended')).scalars())

    def set_access(self, company_id: str, client_id: str, access: str, note: str, by: str) -> dict:
        if access not in ACCESS:
            raise ValueError(f'access must be one of {ACCESS}')
        note = (note or '').strip()[:500]
        with self._lock, self.engine.begin() as conn:
            has = conn.execute(select(func.count()).select_from(db.sessions).where(
                db.sessions.c.company_id == company_id, db.sessions.c.client_id == client_id)).scalar()
            if not has:
                raise KeyError(client_id)
            key = and_(db.company_clients.c.company_id == company_id, db.company_clients.c.client_id == client_id)
            values = {'access': access, 'note': note, 'changed_by': by, 'changed_at': _now()}
            if conn.execute(select(db.company_clients.c.client_id).where(key)).first():
                conn.execute(update(db.company_clients).where(key).values(**values))
            else:
                conn.execute(insert(db.company_clients).values(company_id=company_id, client_id=client_id, **values))
        return {'client_id': client_id, **values}

    def clients(self, company_id: str) -> list[dict]:
        """Every client with a project at this company, newest activity first, with their projects."""
        s, u, v, sub, cc = db.sessions, db.users, db.spec_versions, db.submissions, db.company_clients
        with self.engine.connect() as conn:
            rows = conn.execute(select(s.c.id, s.c.client_id, s.c.sector, s.c.state, s.c.created_at, s.c.updated_at,
                                       u.c.name, u.c.email)
                                .join(u, u.c.id == s.c.client_id)
                                .where(s.c.company_id == company_id)).mappings().all()
            ids = [r['id'] for r in rows]
            names: dict[str, str] = {}
            status: dict[str, str] = {}
            if ids:
                last = (select(v.c.session_id, func.max(v.c.version).label('mv')).where(v.c.session_id.in_(ids))
                        .group_by(v.c.session_id).subquery())
                for sid, spec in conn.execute(select(v.c.session_id, v.c.spec).join(
                        last, and_(v.c.session_id == last.c.session_id, v.c.version == last.c.mv))):
                    meta = (spec or {}).get('meta') or {}
                    names[sid] = meta.get('name') or meta.get('title') or ''
                for sid, st, _at in conn.execute(select(sub.c.session_id, sub.c.status, sub.c.submitted_at)
                                                 .where(sub.c.session_id.in_(ids)).order_by(sub.c.submitted_at)):
                    status[sid] = st
            marks = {r['client_id']: dict(r) for r in conn.execute(
                select(cc).where(cc.c.company_id == company_id)).mappings()}
        out: dict[str, dict] = {}
        for r in rows:
            c = out.setdefault(r['client_id'], {
                'client_id': r['client_id'], 'name': r['name'] or '', 'email': r['email'],
                'first_at': r['created_at'], 'last_at': r['updated_at'], 'projects': [],
                'access': 'active', 'note': '', 'changed_at': None})
            c['first_at'] = min(c['first_at'], r['created_at'])
            c['last_at'] = max(c['last_at'], r['updated_at'])
            c['projects'].append({'id': r['id'], 'sector': r['sector'] or 'app_maker', 'state': r['state'],
                                  'name': names.get(r['id'], ''), 'submission': status.get(r['id']),
                                  'updated_at': r['updated_at']})
        for cid, m in marks.items():
            if cid in out:
                out[cid].update(access=m['access'], note=m['note'], changed_at=m['changed_at'])
        for c in out.values():
            c['projects'].sort(key=lambda p: p['updated_at'], reverse=True)
            c['counts'] = {'projects': len(c['projects']),
                           'sent': sum(1 for p in c['projects'] if p['submission']),
                           'approved': sum(1 for p in c['projects'] if p['submission'] == 'approved')}
        return sorted(out.values(), key=lambda c: c['last_at'], reverse=True)

    # ---- portfolio (design offices) -------------------------------------------------------------
    def works(self, company_id: str) -> list[dict]:
        p = db.portfolio
        with self.engine.connect() as conn:
            rows = conn.execute(select(p.c.id, p.c.item, p.c.image_type).where(p.c.company_id == company_id)
                                .order_by(p.c.position)).mappings().all()
        return [{**dict(r['item']), 'id': r['id'], 'has_image': bool(r['image_type'])} for r in rows]

    def save_work(self, company_id: str, item: dict, work_id: str | None = None) -> dict:
        w = VillaWork.model_validate(item).model_dump()
        p = db.portfolio
        with self._lock, self.engine.begin() as conn:
            if work_id:
                key = and_(p.c.company_id == company_id, p.c.id == work_id)
                if not conn.execute(select(p.c.id).where(key)).first():
                    raise KeyError(work_id)
                w['id'] = work_id
                conn.execute(update(p).where(key).values(item=w))
            else:
                wid = w['id'] or f"w-{int(datetime.now(timezone.utc).timestamp() * 1000):x}"
                if not ID.match(wid):
                    raise ValueError('id: lowercase letters, digits and dashes')
                if conn.execute(select(p.c.id).where(p.c.company_id == company_id, p.c.id == wid)).first():
                    raise ValueError(f'A work with id {wid} already exists')
                last = conn.execute(select(func.max(p.c.position)).where(p.c.company_id == company_id)).scalar()
                w['id'] = wid
                conn.execute(insert(p).values(company_id=company_id, id=wid, position=(last or 0) + 1, item=w))
        return w

    def remove_work(self, company_id: str, work_id: str) -> None:
        with self._lock, self.engine.begin() as conn:
            gone = conn.execute(delete(db.portfolio).where(db.portfolio.c.company_id == company_id,
                                                           db.portfolio.c.id == work_id)).rowcount
        if not gone:
            raise KeyError(work_id)

    def set_image(self, company_id: str, work_id: str, data: bytes, content_type: str) -> None:
        if content_type not in IMAGE_TYPES:
            raise ValueError('Photo: PNG, JPEG or WebP')
        if len(data) > MAX_IMAGE_BYTES:
            raise ValueError('Photo: at most 3 MB')
        with self._lock, self.engine.begin() as conn:
            done = conn.execute(update(db.portfolio).where(db.portfolio.c.company_id == company_id,
                                                           db.portfolio.c.id == work_id)
                                .values(image=data, image_type=content_type)).rowcount
        if not done:
            raise KeyError(work_id)

    def image(self, company_id: str, work_id: str) -> tuple[bytes, str]:
        with self.engine.connect() as conn:
            row = conn.execute(select(db.portfolio.c.image, db.portfolio.c.image_type).where(
                db.portfolio.c.company_id == company_id, db.portfolio.c.id == work_id)).first()
        if not row or not row[1]:
            raise KeyError(work_id)
        return row[0], row[1]
