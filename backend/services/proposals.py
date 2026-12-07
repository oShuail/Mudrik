"""6.1 submit / withdraw / reopen and 6.2 review decisions.

A submission is an immutable snapshot of one spec version plus its scope report, taken when the
client sends the proposal. The lock is enforced by the session state machine in the API
(SUBMITTED and IN_REVIEW are in ``LOCKED``): edits, messages, undo and restore return 409.

Flow (state names from backend/state_machine.py):
  editing -> ready -> submitted          client sends (review checkbox required)
  submitted -> withdrawn -> editing      client withdraws, only before review starts
  submitted -> in_review                 company opens it
  in_review -> approved | changes_requested | declined
  changes_requested | declined -> editing   client reopens the proposal as a draft
"""
from __future__ import annotations

import threading
from copy import deepcopy
from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import insert, select, update

from backend.db import schema as db
from backend.repository import Repository, VersionConflict
from backend.rules.impact import scope_report
from backend.services.company import CompanyStore, similar_projects
from backend.state_machine import State, TransitionError

COLUMNS = ('id', 'session_id', 'company_id', 'sector', 'version', 'status', 'submitted_at')

DECISIONS = {'approve': State.APPROVED, 'request_changes': State.CHANGES, 'decline': State.DECLINED}
STATUS = {State.SUBMITTED: 'submitted', State.IN_REVIEW: 'in_review', State.APPROVED: 'approved',
          State.CHANGES: 'changes_requested', State.DECLINED: 'declined', State.WITHDRAWN: 'withdrawn'}


class NotReviewed(ValueError):
    """422: the client did not tick 'I reviewed the features and screens'."""


class DecisionInvalid(ValueError):
    """422: a decline without a reason, request changes without a comment, or a bad comment target."""


class UnknownSubmission(KeyError):
    """404, also returned for another company's submission so ids do not leak."""


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


class SubmissionStore:
    """Submissions in the database (table ``submissions``): the fixed columns plus one JSON
    document with the frozen spec, scope, history, similar projects, decision, comments and
    estimate overrides."""

    def __init__(self, repo: Repository, companies: CompanyStore, engine) -> None:
        self.repo, self.companies, self.engine = repo, companies, engine
        self._lock = threading.RLock()

    # ---- storage ----------------------------------------------------------------------------------
    @staticmethod
    def _from_row(row) -> dict:
        return {**dict(row['data']), **{k: row[k] for k in COLUMNS}}

    def _load(self, sub_id: str) -> dict | None:
        with self.engine.connect() as conn:
            row = conn.execute(select(db.submissions).where(db.submissions.c.id == sub_id)).mappings().first()
        return self._from_row(row) if row else None

    def _insert(self, sub: dict) -> None:
        with self.engine.begin() as conn:
            conn.execute(insert(db.submissions).values(
                **{k: sub[k] for k in COLUMNS}, data={k: v for k, v in sub.items() if k not in COLUMNS}))

    def _save(self, sub: dict) -> None:
        with self.engine.begin() as conn:
            conn.execute(update(db.submissions).where(db.submissions.c.id == sub['id']).values(
                status=sub['status'], data={k: v for k, v in sub.items() if k not in COLUMNS}))

    def _latest_for(self, sid: str) -> dict | None:
        with self.engine.connect() as conn:
            row = conn.execute(select(db.submissions).where(db.submissions.c.session_id == sid)
                               .order_by(db.submissions.c.submitted_at.desc()).limit(1)).mappings().first()
        return self._from_row(row) if row else None

    # ---- client side (6.1) ----------------------------------------------------------------------
    def submit(self, sid: str, expected_version: int, reviewed: bool) -> dict:
        if not reviewed:
            raise NotReviewed('Tick "I reviewed the features and screens" before sending')
        if self.repo.sector(sid) == 'real_estate':
            return self._submit_brief(sid, expected_version)
        with self._lock:
            _, company_id = self.repo.owner(sid)
            if company_id is None:
                raise TransitionError('This project has no studio to send it to')
            company = self.companies.get(company_id)
            if not self.companies.is_open(company):
                raise TransitionError('This studio is not accepting proposals right now')
            session = self.repo.get(sid)
            if session['state'] not in (State.EDITING, State.READY):
                raise TransitionError(f"{session['state'].value} cannot be submitted")
            catalog = self.companies.catalog_for(company_id)
            if not catalog or catalog.rate is None:
                raise TransitionError('This studio has not set up its catalog and rates yet')
            path = [State.READY, State.SUBMITTED] if session['state'] == State.EDITING else [State.SUBMITTED]
            self.repo.transition(sid, path, expected_version)
            version = self.repo.get_version(sid, expected_version)
            spec = version['spec'].model_dump(mode='json')
            scope = scope_report(spec, catalog)
            catalog_ids = [f['catalog_id'] for f in spec['features'] if f['catalog_id'] and f['status'] != 'excluded']
            sub = {
                'id': str(uuid4()), 'session_id': sid, 'company_id': company_id, 'sector': company['sector'],
                'version': expected_version, 'spec': spec, 'scope': scope,
                'history': [{k: v for k, v in e.items() if k != 'spec'} for e in self.repo.list_versions(sid)],
                'similar_projects': similar_projects(catalog_ids, company['past_projects']),
                'submitted_at': _now(), 'status': 'submitted', 'review_started_at': None,
                'decision': None, 'comments': [], 'estimate_overrides': [],
                # TODO(6.1): "email the company" needs a mail provider; the studio sees it in its inbox.
                'notified': 'inbox only (no email provider configured)',
            }
            self._insert(sub)
            return deepcopy(sub)

    def _submit_brief(self, sid: str, expected_version: int) -> dict:
        """Real estate: freeze the brief and its board (computed with the office's design fee) for the
        office's review. The office approves the brief and the preview together (RE-O3, RE-O7)."""
        from backend.real_estate import board as board_mod
        with self._lock:
            _, company_id = self.repo.owner(sid)
            if company_id is None:
                raise TransitionError('This brief has no office to send it to')
            company = self.companies.get(company_id)
            if not self.companies.is_open(company):
                raise TransitionError('This office is not accepting briefs right now')
            session = self.repo.get(sid)
            if session['state'] not in (State.EDITING, State.READY):
                raise TransitionError(f"{session['state'].value} cannot be submitted")
            path = [State.READY, State.SUBMITTED] if session['state'] == State.EDITING else [State.SUBMITTED]
            self.repo.transition(sid, path, expected_version)
            spec = self.repo.get_version(sid, expected_version)['spec']
            board = board_mod.compute(spec, company['settings']['design_fee'])
            sub = {
                'id': str(uuid4()), 'session_id': sid, 'company_id': company_id, 'sector': 'real_estate',
                'version': expected_version, 'brief': spec.model_dump(mode='json'), 'board': board,
                'history': [{k: v for k, v in e.items() if k != 'spec'} for e in self.repo.list_versions(sid)],
                'submitted_at': _now(), 'status': 'submitted', 'review_started_at': None,
                'decision': None, 'comments': [], 'estimate_overrides': [],
                'notified': 'inbox only (no email provider configured)',
            }
            self._insert(sub)
            return deepcopy(sub)

    def withdraw(self, sid: str, expected_version: int) -> dict:
        with self._lock:
            sub = self._current(sid)
            if self.repo.get(sid)['state'] != State.SUBMITTED:
                raise TransitionError('The studio already started the review; it can no longer be withdrawn')
            self.repo.transition(sid, [State.WITHDRAWN, State.EDITING], expected_version)
            sub['status'] = 'withdrawn'
            sub['withdrawn_at'] = _now()
            self._save(sub)
            return deepcopy(sub)

    def reopen(self, sid: str, expected_version: int) -> None:
        """Back to editing after changes were requested or the proposal was declined."""
        with self._lock:
            state = self.repo.get(sid)['state']
            reopenable = (State.CHANGES, State.DECLINED) + ((State.APPROVED,) if self.repo.sector(sid) == 'real_estate' else ())
            if state not in reopenable:
                raise TransitionError(f'{state.value} cannot be reopened')
            self.repo.transition(sid, [State.EDITING], expected_version)

    def for_session(self, sid: str) -> dict | None:
        self.repo.get(sid)  # 404 for an unknown session
        return self._latest_for(sid)

    def _current(self, sid: str) -> dict:
        sub = self._latest_for(sid)
        if sub is None:
            raise VersionConflict('This project has not been sent yet')
        return sub

    # ---- studio side (6.2) ----------------------------------------------------------------------
    def _owned(self, company_id: str, sub_id: str) -> dict:
        sub = self._load(sub_id)
        if sub is None or sub['company_id'] != company_id:
            raise UnknownSubmission(sub_id)
        return sub

    def inbox(self, company_id: str, sector: str | None = None) -> list[dict]:
        now = datetime.now(timezone.utc)
        q = select(db.submissions).where(db.submissions.c.company_id == company_id)
        if sector:
            q = q.where(db.submissions.c.sector == sector)
        with self.engine.connect() as conn:
            subs = [self._from_row(r) for r in conn.execute(q.order_by(db.submissions.c.submitted_at.desc())).mappings()]
        rows = []
        for s in subs:
            if s['sector'] == 'real_estate':
                rows.append(_brief_row(s, now))
                continue
            flags = [f['feature_id'] for f in s['scope']['feasibility'] if f['status'] != 'supported']
            review = [f.get('title') or f['id'] for f in s['spec']['features'] if f['status'] == 'needs_review']
            waiting_until = datetime.fromisoformat((s['decision'] or {}).get('at') or s.get('withdrawn_at') or now.isoformat())
            rows.append({
                'id': s['id'], 'session_id': s['session_id'], 'sector': s['sector'],
                'app_name': s['spec']['meta'].get('name') or '', 'category': s['spec']['meta']['category'],
                'version': s['version'], 'status': s['status'], 'submitted_at': s['submitted_at'],
                'days_waiting': (waiting_until - datetime.fromisoformat(s['submitted_at'])).days,
                'budget_fit': s['scope']['budget_fit'], 'estimate': s['scope']['estimate'],
                'budget_sar_max': s['spec']['constraints'].get('budget_sar_max'),
                'risk_flags': len(flags) + len(review) + len(s['scope']['estimate']['unpriced']),
            })
        return rows

    def get(self, company_id: str, sub_id: str) -> dict:
        return self._owned(company_id, sub_id)

    def start_review(self, company_id: str, sub_id: str) -> dict:
        with self._lock:
            sub = self._owned(company_id, sub_id)
            if sub['status'] == 'submitted':
                self.repo.transition(sub['session_id'], [State.IN_REVIEW], None)
                sub['status'], sub['review_started_at'] = 'in_review', _now()
                self._save(sub)
            return sub

    def decide(self, company_id: str, reviewer: str, sub_id: str, decision: str, reason: str,
               comments: list[dict], override: dict | None) -> dict:
        with self._lock:
            sub = self._owned(company_id, sub_id)
            if sub['status'] not in ('submitted', 'in_review'):
                raise TransitionError(f"This proposal is already {sub['status']}")
            reason = reason.strip()
            if decision == 'decline' and not reason:
                raise DecisionInvalid('Give the client a reason for declining')
            if decision == 'request_changes' and not comments:
                raise DecisionInvalid('Pin at least one comment to a feature or a screen')
            if sub['sector'] == 'real_estate':
                targets = {'floor': {f['key'] for f in sub['board']['floors']},
                           'block': {b['id'] for b in sub['board']['preview']['blocks']},
                           'space': {sp['id'] for f in sub['board']['floors'] for sp in f['spaces']}, 'general': {''}}
            else:
                targets = {'feature': {f['id'] for f in sub['spec']['features']},
                           'screen': {s['id'] for s in sub['spec']['screens']}, 'general': {''}}
            for c in comments:
                if c['target_id'] not in targets.get(c['target_type'], set()):
                    raise DecisionInvalid(f"{c['target_type']} {c['target_id']} is not in this proposal")
            path = ([State.IN_REVIEW] if sub['status'] == 'submitted' else []) + [DECISIONS[decision]]
            self.repo.transition(sub['session_id'], path, None)
            at = _now()
            sub['review_started_at'] = sub['review_started_at'] or at
            sub['status'] = STATUS[DECISIONS[decision]]
            sub['decision'] = {'decision': decision, 'reason': reason, 'by': reviewer, 'at': at}
            sub['comments'] = [{**c, 'id': i + 1, 'by': reviewer, 'at': at} for i, c in enumerate(comments)]
            if override:
                # Every reviewer override is kept with the original estimate: future training data.
                sub['estimate_overrides'].append({**override, 'original': deepcopy(sub['scope']['estimate']),
                                                  'by': reviewer, 'at': at})
            self._save(sub)
            return sub


def _brief_row(s: dict, now) -> dict:
    """An inbox row for a real estate brief, in the same shape as an app proposal's row."""
    b, brief = s['board'], s['brief']
    cost = b.get('cost') or {}
    waiting_until = datetime.fromisoformat((s['decision'] or {}).get('at') or s.get('withdrawn_at') or now.isoformat())
    district = brief['land'].get('district') or ''
    return {
        'id': s['id'], 'session_id': s['session_id'], 'sector': 'real_estate',
        'app_name': brief['meta'].get('title') or district, 'category': 'villa',
        'version': s['version'], 'status': s['status'], 'submitted_at': s['submitted_at'],
        'days_waiting': (waiting_until - datetime.fromisoformat(s['submitted_at'])).days,
        'budget_fit': {'within': 'within_budget', 'may_exceed': 'may_exceed', 'over': 'over_budget'}.get(cost.get('budget_check'), 'no_budget'),
        'estimate': {'sar_min': cost.get('build', {}).get('low'), 'sar_max': cost.get('build', {}).get('high'),
                     'total_m2': b.get('total_m2'), 'allowed_m2': b.get('allowed_total_m2')},
        'budget_sar_max': brief['budget'].get('max_sar'),
        'risk_flags': sum(1 for f in b.get('flags', []) if f['level'] == 'warn'),
    }


def client_view(sub: dict | None) -> dict | None:
    """What the client sees of their own submission: status, decision and pinned comments.
    Internal estimate overrides stay with the company."""
    if sub is None:
        return None
    keep = ('id', 'version', 'status', 'submitted_at', 'review_started_at', 'decision', 'comments', 'notified', 'sector')
    return {k: sub.get(k) for k in keep}
