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

from backend.repository import Repository, VersionConflict
from backend.rules.impact import scope_report
from backend.services.company import CompanyStore, similar_projects
from backend.state_machine import State, TransitionError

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
    def __init__(self, repo: Repository, companies: CompanyStore) -> None:
        self.repo, self.companies = repo, companies
        self._lock = threading.RLock()
        self._subs: dict[str, dict] = {}
        self._by_session: dict[str, str] = {}

    # ---- client side (6.1) ----------------------------------------------------------------------
    def submit(self, sid: str, expected_version: int, reviewed: bool, sector: str = 'app_maker') -> dict:
        if not reviewed:
            raise NotReviewed('Tick "I reviewed the features and screens" before sending')
        company_id = self.companies.default_for(sector)
        company = self.companies.get(company_id)
        with self._lock:
            session = self.repo.get(sid)
            if session['state'] not in (State.EDITING, State.READY):
                raise TransitionError(f"{session['state'].value} cannot be submitted")
            path = [State.READY, State.SUBMITTED] if session['state'] == State.EDITING else [State.SUBMITTED]
            self.repo.transition(sid, path, expected_version)
            version = self.repo.get_version(sid, expected_version)
            spec = version['spec'].model_dump(mode='json')
            scope = scope_report(spec, company['catalog'], self.companies.mean_rate(company_id))
            catalog_ids = [f['catalog_id'] for f in spec['features'] if f['catalog_id'] and f['status'] != 'excluded']
            sub = {
                'id': str(uuid4()), 'session_id': sid, 'company_id': company_id, 'sector': sector,
                'version': expected_version, 'spec': spec, 'scope': scope,
                'history': [{k: v for k, v in e.items() if k != 'spec'} for e in self.repo.list_versions(sid)],
                'similar_projects': similar_projects(catalog_ids, company['past_projects']),
                'submitted_at': _now(), 'status': 'submitted', 'review_started_at': None,
                'decision': None, 'comments': [], 'estimate_overrides': [],
                # TODO(6.1): "email the company" needs a mail provider; the company sees it in its inbox.
                'notified': 'inbox only (no email provider configured)',
            }
            self._subs[sub['id']] = sub
            self._by_session[sid] = sub['id']
            return deepcopy(sub)

    def withdraw(self, sid: str, expected_version: int) -> dict:
        with self._lock:
            sub = self._current(sid)
            if self.repo.get(sid)['state'] != State.SUBMITTED:
                raise TransitionError('The company already started the review; it can no longer be withdrawn')
            self.repo.transition(sid, [State.WITHDRAWN, State.EDITING], expected_version)
            sub['status'] = 'withdrawn'
            sub['withdrawn_at'] = _now()
            return deepcopy(sub)

    def reopen(self, sid: str, expected_version: int) -> None:
        """Back to editing after changes were requested or the proposal was declined."""
        with self._lock:
            state = self.repo.get(sid)['state']
            if state not in (State.CHANGES, State.DECLINED):
                raise TransitionError(f'{state.value} cannot be reopened')
            self.repo.transition(sid, [State.EDITING], expected_version)

    def for_session(self, sid: str) -> dict | None:
        self.repo.get(sid)  # 404 for an unknown session
        with self._lock:
            sub_id = self._by_session.get(sid)
            return deepcopy(self._subs[sub_id]) if sub_id else None

    def _current(self, sid: str) -> dict:
        sub_id = self._by_session.get(sid)
        if not sub_id:
            raise VersionConflict('This project has not been sent yet')
        return self._subs[sub_id]

    # ---- company side (6.2) ----------------------------------------------------------------------
    def _owned(self, company_id: str, sub_id: str) -> dict:
        sub = self._subs.get(sub_id)
        if sub is None or sub['company_id'] != company_id:
            raise UnknownSubmission(sub_id)
        return sub

    def inbox(self, company_id: str, sector: str | None = None) -> list[dict]:
        now = datetime.now(timezone.utc)
        rows = []
        with self._lock:
            for s in self._subs.values():
                if s['company_id'] != company_id or (sector and s['sector'] != sector):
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
        return sorted(rows, key=lambda r: r['submitted_at'], reverse=True)

    def get(self, company_id: str, sub_id: str) -> dict:
        with self._lock:
            return deepcopy(self._owned(company_id, sub_id))

    def start_review(self, company_id: str, sub_id: str) -> dict:
        with self._lock:
            sub = self._owned(company_id, sub_id)
            if sub['status'] == 'submitted':
                self.repo.transition(sub['session_id'], [State.IN_REVIEW], None)
                sub['status'], sub['review_started_at'] = 'in_review', _now()
            return deepcopy(sub)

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
            targets = {'feature': {f['id'] for f in sub['spec']['features']},
                       'screen': {s['id'] for s in sub['spec']['screens']}, 'general': {''}}
            for c in comments:
                if c['target_id'] not in targets[c['target_type']]:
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
            return deepcopy(sub)


def client_view(sub: dict | None) -> dict | None:
    """What the client sees of their own submission: status, decision and pinned comments.
    Internal estimate overrides stay with the company."""
    if sub is None:
        return None
    keep = ('id', 'version', 'status', 'submitted_at', 'review_started_at', 'decision', 'comments', 'notified', 'sector')
    return {k: sub.get(k) for k in keep}
