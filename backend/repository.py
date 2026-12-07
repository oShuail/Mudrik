"""3.1. Session storage. Versions are append-only: undo and restore copy an old version into a
new one; nothing is overwritten or deleted.

``SqlRepository`` is the runtime store: the same logic as ``InMemoryRepository`` with every change
written to the database (backend/db/schema.py: Supabase Postgres in production, a local SQLite file
otherwise). ``InMemoryRepository`` stays for unit tests of the logic alone.
"""
from __future__ import annotations

import json
import threading
from copy import deepcopy
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Protocol
from uuid import uuid4

from backend.schemas import AppSpec
from backend.state_machine import State, can_edit, move

ROOT = Path(__file__).resolve().parents[1]
FIXTURE_SPEC = ROOT / 'contracts' / 'example_spec.json'


class UnknownSession(KeyError):
    """No session with this id. API maps it to 404."""


class UnknownVersion(KeyError):
    """No such version in this session. API maps it to 404."""


class VersionConflict(ValueError):
    """The caller's expected version is not the latest, or the session cannot take edits. 409."""


def _spec_models() -> dict:
    from backend.real_estate.brief_schemas import BriefSpec
    return {'app_maker': AppSpec, 'real_estate': BriefSpec}


SPEC_MODELS = _spec_models()


def spec_model(session: dict):
    return SPEC_MODELS[session.get('sector', 'app_maker')]


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def load_fixture_spec() -> AppSpec:
    return AppSpec.model_validate(json.loads(FIXTURE_SPEC.read_text(encoding='utf-8')))


class Repository(Protocol):
    def create(self, spec: AppSpec | None = None, mode: str = 'fixture', client_id: str | None = None,
               company_id: str | None = None) -> dict: ...
    def get(self, sid: str) -> dict: ...
    def latest_spec(self, sid: str) -> AppSpec | None: ...
    def list_versions(self, sid: str) -> list[dict]: ...
    def get_version(self, sid: str, version: int) -> dict: ...
    def append_version(self, sid: str, spec: AppSpec | dict, summary: str, change_type: str,
                       expected_version: int | None, created_by: str = 'client',
                       require_editable: bool = True) -> dict: ...
    def stage(self, sid: str, kind: str, candidate: dict, details: dict, expected_version: int) -> dict: ...
    def decide(self, sid: str, kind: str, proposal_id: str, expected_version: int, confirm: bool) -> None: ...
    def restore(self, sid: str, version: int, expected_version: int | None) -> dict: ...
    def undo(self, sid: str, expected_version: int | None) -> dict: ...
    def set_state(self, sid: str, target: State) -> State: ...
    def transition(self, sid: str, path: list[State], expected_version: int | None) -> State: ...
    def add_message(self, sid: str, role: str, text: str,
                    selected_component_id: str | None = None, **extra: Any) -> dict: ...


class InMemoryRepository:
    """Thread-safe, process-local store. Every read returns a deep copy."""

    def __init__(self) -> None:
        self._sessions: dict[str, dict] = {}
        self._lock = threading.RLock()
        self._message_locks = {}

    # ---- sessions -------------------------------------------------------
    def create(self, spec: AppSpec | None = None, mode: str = 'fixture', client_id: str | None = None,
               company_id: str | None = None, sector: str = 'app_maker') -> dict:
        """Create a session. With a spec it starts in editing at v1; without one it starts in intake.
        ``client_id`` owns it; ``company_id`` is the studio it is made for (its catalog prices it).
        ``sector``: app_maker sessions hold App Specs, real_estate sessions hold Brief Specs; versions,
        undo, impact staging and the state machine are the same for both."""
        if sector not in SPEC_MODELS:
            raise ValueError(f'Unknown sector {sector}')
        sid = str(uuid4())
        session = {'id': sid, 'state': State.INTAKE, 'mode': mode, 'versions': [], 'messages': [],
                   'created_at': _now(), 'client_id': client_id, 'company_id': company_id, 'sector': sector}
        with self._lock:
            self._sessions[sid] = session
            self._message_locks[sid] = threading.Lock()
            if spec is not None:
                session['state'] = move(move(State.INTAKE, State.GENERATING), State.EDITING)
                self._append(session, spec, 'Initial version', 'initial', 'system')
        return self.get(sid)

    def message_turn(self, sid):
        # Serialize conversation turns for this client while other sessions can call the LLM.
        with self._lock:
            self._session(sid)
            return self._message_locks[sid]

    def _session(self, sid: str) -> dict:
        try:
            return self._sessions[sid]
        except KeyError:
            raise UnknownSession(sid) from None

    def get(self, sid: str) -> dict:
        with self._lock:
            return deepcopy(self._session(sid))

    def sector(self, sid: str) -> str:
        with self._lock:
            return self._session(sid).get('sector', 'app_maker')

    def set_state(self, sid: str, target: State) -> State:
        with self._lock:
            session = self._session(sid)
            session['state'] = move(session['state'], target)
            return session['state']

    def transition(self, sid: str, path: list[State], expected_version: int | None) -> State:
        """6.1/6.2: walk the state table through ``path`` atomically (all steps or none), after
        checking the caller still sees the latest version and nothing is pending."""
        with self._lock:
            session = self._session(sid)
            latest = len(session['versions'])
            if expected_version is not None and expected_version != latest:
                raise VersionConflict(f'Expected version {expected_version} but latest is {latest}')
            if session.get('pending'):
                raise VersionConflict('Confirm or cancel the pending change first')
            state = session['state']
            for target in path:
                state = move(state, target)  # TransitionError (409) leaves the session unchanged
            session['state'] = state
            return state

    # ---- versions -------------------------------------------------------
    def latest_spec(self, sid: str) -> AppSpec | None:
        with self._lock:
            versions = self._session(sid)['versions']
            return deepcopy(versions[-1]['spec']) if versions else None

    def list_versions(self, sid: str) -> list[dict]:
        with self._lock:
            return [{k: v for k, v in entry.items() if k != 'spec'}
                    for entry in self._session(sid)['versions']]

    def get_version(self, sid: str, version: int) -> dict:
        with self._lock:
            versions = self._session(sid)['versions']
            if not 1 <= version <= len(versions):
                raise UnknownVersion(version)
            return deepcopy(versions[version - 1])

    def append_version(self, sid: str, spec: AppSpec | dict, summary: str, change_type: str,
                       expected_version: int | None, created_by: str = 'client',
                       require_editable: bool = True) -> dict:
        """Validate and append ``spec`` as the next version. ``expected_version`` must equal the
        current latest version (optimistic concurrency); pass None only for system writes."""
        with self._lock:
            session = self._session(sid)
            self._check_writable(session, expected_version, require_editable)
            return deepcopy(self._append(session, spec, summary, change_type, created_by))

    def stage(self, sid, kind, candidate, details, expected_version):
        with self._lock:
            session = self._session(sid)
            if kind == 'style' and session['state'] == State.DIAGNOSING:
                self._check_writable(session, expected_version, False)
            else:
                self._check_writable(session, expected_version, True)
            proposal = dict(id=str(uuid4()), kind=kind, details=deepcopy(details))
            validated = spec_model(session).model_validate(candidate)
            session['state'] = move(session['state'], State.IMPACT)
            session['pending'] = proposal
            session['candidate'] = validated
            return deepcopy(proposal)

    def decide(self, sid, kind, proposal_id, expected_version, confirm):
        with self._lock:
            session = self._session(sid)
            self._check_writable(session, expected_version, False)
            pending = session.get('pending') or {}
            if session['state'] != State.IMPACT or pending.get('id') != proposal_id or pending.get('kind') != kind:
                raise VersionConflict('This proposal is no longer pending')
            if confirm:
                self._append(session, session['candidate'], 'Confirmed ' + kind, kind, 'client')
            session['state'] = move(session['state'], State.EDITING)
            del session['pending'], session['candidate']

    def restore(self, sid: str, version: int, expected_version: int | None) -> dict:
        with self._lock:
            session = self._session(sid)
            self._check_writable(session, expected_version, True)
            if not 1 <= version <= len(session['versions']):
                raise UnknownVersion(version)
            source = session['versions'][version - 1]['spec']
            return deepcopy(self._append(session, source, f'Restored v{version}', 'restore', 'client',
                                         restored_from=version))

    def undo(self, sid: str, expected_version: int | None) -> dict:
        """Restore the version before the latest one, as a new version."""
        with self._lock:
            session = self._session(sid)
            self._check_writable(session, expected_version, True)
            target = session['versions'][-1]['undo_to'] if session['versions'] else None
            if target is None:
                raise VersionConflict('Nothing to undo')
            source = session['versions'][target - 1]
            entry = self._append(session, source['spec'], f'Undo (back to v{target})', 'undo', 'client',
                                 restored_from=target)
            entry['undo_to'] = source['undo_to']  # undoing again keeps walking back
            return deepcopy(entry)

    def _check_writable(self, session: dict, expected_version: int | None, require_editable: bool) -> None:
        if require_editable and not can_edit(session['state']):
            raise VersionConflict(f"Session is {session['state'].value}; edits are not allowed")
        latest = len(session['versions'])
        if expected_version is not None and expected_version != latest:
            raise VersionConflict(f'Expected version {expected_version} but latest is {latest}')

    @staticmethod
    def _append(session: dict, spec, summary: str, change_type: str, created_by: str,
                restored_from: int | None = None) -> dict:
        number = len(session['versions']) + 1
        data = spec.model_dump(mode='json') if hasattr(spec, 'model_dump') else deepcopy(spec)
        data['spec_version'] = number
        validated = spec_model(session).model_validate(data)  # never store an invalid spec
        parent = None if number == 1 else number - 1
        # undo_to: which version Undo restores from here. undo() overrides it so repeated Undo
        # walks back through history instead of toggling between two versions.
        entry = {'version': number, 'spec': validated, 'parent_version': parent, 'undo_to': parent,
                 'change_summary': summary[:200], 'change_type': change_type,
                 'created_by': created_by, 'restored_from': restored_from, 'created_at': _now()}
        session['versions'].append(entry)
        return entry

    # ---- messages -------------------------------------------------------
    def add_message(self, sid: str, role: str, text: str,
                    selected_component_id: str | None = None, **extra: Any) -> dict:
        with self._lock:
            session = self._session(sid)
            message = {'id': len(session['messages']) + 1, 'role': role, 'text': text,
                       'selected_component_id': selected_component_id, 'created_at': _now(), **extra}
            session['messages'].append(message)
            return deepcopy(message)


# Backwards-compatible name used by the starter scaffold.
FixtureRepository = InMemoryRepository


def _persisted(method):
    """Run an InMemoryRepository mutation, then write what changed. On any error the cached copy is
    dropped, so the next read reloads the last committed state from the database."""
    def run(self, sid, *args, **kwargs):
        with self._lock:
            try:
                result = method(self, sid, *args, **kwargs)
                self._flush(sid)
                return result
            except BaseException:
                self._sessions.pop(sid, None)
                self._saved.pop(sid, None)
                raise
    run.__name__, run.__doc__ = method.__name__, method.__doc__
    return run


class SqlRepository(InMemoryRepository):
    """Database-backed sessions. Reads come from a write-through cache that is filled from the
    database on first use, so a restart loses nothing. One process owns writes (a single API
    instance); the database is the source of truth."""

    def __init__(self, engine) -> None:
        super().__init__()
        self.engine = engine
        self._saved: dict[str, tuple[int, int]] = {}
        self.catalog_for = None  # set by the API: sid -> the session's studio catalog

    # ---- load and save ---------------------------------------------------
    def _session(self, sid: str) -> dict:
        if sid in self._sessions:
            return self._sessions[sid]
        from sqlalchemy import select
        from backend.db import schema as db
        with self.engine.connect() as conn:
            row = conn.execute(select(db.sessions).where(db.sessions.c.id == sid)).mappings().first()
            if row is None:
                raise UnknownSession(sid)
            vrows = conn.execute(select(db.spec_versions).where(db.spec_versions.c.session_id == sid)
                                 .order_by(db.spec_versions.c.version)).mappings().all()
            mrows = conn.execute(select(db.messages).where(db.messages.c.session_id == sid)
                                 .order_by(db.messages.c.id)).mappings().all()
        sector = row['sector'] or 'app_maker'
        model = SPEC_MODELS[sector]
        session = {'id': sid, 'state': State(row['state']), 'mode': row['mode'], 'created_at': row['created_at'],
                   'client_id': row['client_id'], 'company_id': row['company_id'], 'sector': sector,
                   'versions': [{'version': v['version'], 'spec': model.model_validate(v['spec']),
                                 'parent_version': v['parent_version'], 'undo_to': v['undo_to'],
                                 'change_summary': v['change_summary'], 'change_type': v['change_type'],
                                 'created_by': v['created_by'], 'restored_from': v['restored_from'],
                                 'created_at': v['created_at']} for v in vrows],
                   'messages': [{'id': m['id'], 'role': m['role'], 'text': m['text'],
                                 'selected_component_id': m['selected_component_id'], 'created_at': m['created_at'],
                                 **(m['extra'] or {})} for m in mrows]}
        if row['pending'] is not None:
            session['pending'] = row['pending']
            session['candidate'] = model.model_validate(row['candidate'])
        self._sessions[sid] = session
        self._message_locks.setdefault(sid, threading.Lock())
        self._saved[sid] = (len(session['versions']), len(session['messages']))
        return session

    def _flush(self, sid: str, new: bool = False) -> None:
        from sqlalchemy import insert, update
        from backend.db import schema as db
        s = self._sessions[sid]
        saved_v, saved_m = self._saved.get(sid, (0, 0))
        candidate = s.get('candidate')
        values = dict(state=s['state'].value, mode=s['mode'], pending=deepcopy(s.get('pending')),
                      candidate=candidate.model_dump(mode='json') if candidate is not None else None,
                      updated_at=_now())
        with self.engine.begin() as conn:
            if new:
                conn.execute(insert(db.sessions).values(id=sid, client_id=s.get('client_id'), sector=s.get('sector', 'app_maker'),
                                                        company_id=s.get('company_id'), created_at=s['created_at'], **values))
            else:
                conn.execute(update(db.sessions).where(db.sessions.c.id == sid).values(**values))
            for e in s['versions'][saved_v:]:
                conn.execute(insert(db.spec_versions).values(
                    session_id=sid, version=e['version'], spec=e['spec'].model_dump(mode='json'),
                    parent_version=e['parent_version'], undo_to=e['undo_to'], restored_from=e['restored_from'],
                    change_summary=e['change_summary'], change_type=e['change_type'], created_by=e['created_by'],
                    created_at=e['created_at']))
            core = ('id', 'role', 'text', 'selected_component_id', 'created_at')
            for m in s['messages'][saved_m:]:
                conn.execute(insert(db.messages).values(
                    session_id=sid, **{k: m.get(k) for k in core},
                    extra={k: v for k, v in m.items() if k not in core}))
        self._saved[sid] = (len(s['versions']), len(s['messages']))

    # ---- writes ------------------------------------------------------------
    def create(self, spec: AppSpec | None = None, mode: str = 'fixture', client_id: str | None = None,
               company_id: str | None = None, sector: str = 'app_maker') -> dict:
        with self._lock:
            sid = super().create(spec, mode, client_id, company_id, sector)['id']
            try:
                self._flush(sid, new=True)
            except BaseException:
                self._sessions.pop(sid, None)
                raise
            return self.get(sid)

    set_state = _persisted(InMemoryRepository.set_state)
    transition = _persisted(InMemoryRepository.transition)
    append_version = _persisted(InMemoryRepository.append_version)
    stage = _persisted(InMemoryRepository.stage)
    decide = _persisted(InMemoryRepository.decide)
    restore = _persisted(InMemoryRepository.restore)
    undo = _persisted(InMemoryRepository.undo)
    add_message = _persisted(InMemoryRepository.add_message)

    # ---- reads for the client's project list -------------------------------
    def list_for_client(self, client_id: str, limit: int = 100) -> list[dict]:
        from sqlalchemy import select
        from backend.db import schema as db
        with self.engine.connect() as conn:
            ids = conn.execute(select(db.sessions.c.id).where(db.sessions.c.client_id == client_id)
                               .order_by(db.sessions.c.updated_at.desc()).limit(limit)).scalars().all()
        return [self.get(sid) for sid in ids]

    def owner(self, sid: str) -> tuple[str | None, str | None]:
        with self._lock:
            s = self._session(sid)
            return s.get('client_id'), s.get('company_id')
