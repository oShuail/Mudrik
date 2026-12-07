"""3.1. Run from repo root: python -m uvicorn backend.main:app --reload

Errors: 404 unknown session/version, 409 invalid state or stale version, 422 invalid payload.
"""
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Literal

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from backend.api_models import (DecisionIn, ExpectedVersion, LoginIn, MessageView, PatchIn, ProposalDecision, RatesIn,
                                SessionView, SubmitIn, VersionInfo, VersionList)
from backend.orchestrator import apply_component_patch, handle_message
from backend.repository import (InMemoryRepository, UnknownSession, UnknownVersion, VersionConflict,
                                load_fixture_spec)
from backend.schemas import AppSpec, MessageIn, SessionOut
from backend.rules.impact import scope_options, scope_report
from backend.services.auth import Accounts, AuthError, Forbidden, Principal
from backend.services.company import CatalogImportError, CompanyStore
from backend.services.export import export_proposal
from backend.services.proposals import (DecisionInvalid, NotReviewed, SubmissionStore, UnknownSubmission,
                                        client_view)
from backend.services.reference import propose_theme, save_screenshot
from backend.services.spec_builder import load_catalog
from backend.services.llm import get_llm
from backend.services.patch import PatchRejected
from backend.state_machine import LOCKED, TransitionError

app = FastAPI(title='Mudrik', version='0.2.0')
app.add_middleware(CORSMiddleware, allow_origins=[os.getenv('FRONTEND_ORIGIN', 'http://localhost:3000')],
                   allow_methods=['GET', 'POST'], allow_headers=['*'])
repo = InMemoryRepository()
companies = CompanyStore()
submissions = SubmissionStore(repo, companies)
accounts = Accounts()
llm_factory = get_llm  # replaced in tests; provider chosen by MUDRIK_LLM_PROVIDER


@app.exception_handler(UnknownSession)
def _unknown_session(_: Request, __: UnknownSession):
    return JSONResponse(status_code=404, content={'detail': 'Unknown session'})


@app.exception_handler(UnknownVersion)
def _unknown_version(_: Request, exc: UnknownVersion):
    return JSONResponse(status_code=404, content={'detail': f'Unknown version {exc.args[0]}'})


@app.exception_handler(PatchRejected)
def _rejected(_: Request, exc: PatchRejected):
    return JSONResponse(status_code=422, content={'detail': str(exc)})


@app.exception_handler(UnknownSubmission)
def _unknown_submission(_: Request, __: UnknownSubmission):
    return JSONResponse(status_code=404, content={'detail': 'Unknown submission'})


@app.exception_handler(AuthError)
def _auth(_: Request, exc: AuthError):
    return JSONResponse(status_code=401, content={'detail': str(exc)}, headers={'WWW-Authenticate': 'Bearer'})


@app.exception_handler(Forbidden)
def _forbidden(_: Request, exc: Forbidden):
    return JSONResponse(status_code=403, content={'detail': str(exc)})


@app.exception_handler(NotReviewed)
@app.exception_handler(DecisionInvalid)
def _invalid(_: Request, exc: ValueError):
    return JSONResponse(status_code=422, content={'detail': str(exc)})


@app.exception_handler(VersionConflict)
@app.exception_handler(TransitionError)
def _conflict(_: Request, exc: ValueError):
    return JSONResponse(status_code=409, content={'detail': str(exc)})


def session_view(sid: str) -> SessionView:
    session = repo.get(sid)
    latest = session['versions'][-1] if session['versions'] else None
    return SessionView(id=sid, state=session['state'].value, spec=latest['spec'] if latest else None,
                       version=latest['version'] if latest else None, mode=session['mode'], pending=session.get('pending'))


@app.get('/health')
def health():
    return {'status': 'ok', 'storage': 'memory', 'demo_login': accounts.demo_account}


@app.post('/sessions', response_model=SessionOut, status_code=201)
def create_session():
    """Fixture session: starts in editing with the hand-written coffee spec as v1."""
    s = repo.create(load_fixture_spec(), mode='fixture')
    return SessionOut(id=s['id'], state=s['state'].value, spec=s['versions'][-1]['spec'], mode='fixture')


@app.post('/sessions/intake', response_model=SessionView, status_code=201)
def create_intake_session():
    """Empty session in intake; the first prototype comes from chat (3.3)."""
    s = repo.create(None, mode='live')
    return session_view(s['id'])


@app.get('/sessions/{sid}', response_model=SessionView)
def get_session(sid: str):
    return session_view(sid)


@app.get('/sessions/{sid}/spec', response_model=AppSpec)
def get_spec(sid: str, version: int | None = Query(default=None, ge=1)):
    if version is not None:
        return repo.get_version(sid, version)['spec']
    spec = repo.latest_spec(sid)
    if spec is None:
        raise HTTPException(409, 'This session has no prototype yet')
    return spec


@app.get('/sessions/{sid}/versions', response_model=VersionList)
def list_versions(sid: str):
    versions = repo.list_versions(sid)
    return VersionList(session_id=sid, latest=versions[-1]['version'] if versions else None,
                       versions=[VersionInfo.model_validate({k: v[k] for k in VersionInfo.model_fields})
                                 for v in versions])


@app.post('/sessions/{sid}/undo', response_model=SessionView)
def undo(sid: str, body: ExpectedVersion):
    repo.undo(sid, body.expected_version)
    return session_view(sid)


@app.post('/sessions/{sid}/versions/{version}/restore', response_model=SessionView)
def restore(sid: str, version: int, body: ExpectedVersion):
    repo.restore(sid, version, body.expected_version)
    return session_view(sid)


@app.post('/sessions/{sid}/messages', response_model=MessageView)
def message(sid: str, body: MessageIn):
    with repo.message_turn(sid):
        return handle_message(repo, sid, body, llm_factory)


@app.post('/sessions/{sid}/patch', response_model=SessionView)
def patch_component(sid: str, body: PatchIn):
    """Apply a ready-made RFC 6902 patch to one component's props (scripted edits; later,
    company-suggested edits). Rejected patches return 422 and leave the version unchanged."""
    state = repo.get(sid)['state']
    if state in LOCKED:  # 6.1: check the lock before validating the patch
        raise VersionConflict(f'Session is {state.value}; it cannot be edited until the company responds')
    apply_component_patch(repo, sid, body.selected_component_id, body.patch, body.expected_version, body.summary)
    return session_view(sid)


@app.get('/sessions/{sid}/scope')
def get_scope(sid: str):
    spec = get_spec(sid, version=None).model_dump(mode='json')
    return scope_report(spec, load_catalog())


@app.post('/sessions/{sid}/impact/options')
def cheaper_options(sid: str, body: ProposalDecision):
    s = repo.get(sid)
    pending = s.get('pending') or {}
    if (pending.get('kind') != 'impact' or pending.get('id') != body.proposal_id
            or len(s['versions']) != body.expected_version):
        raise VersionConflict('The impact proposal has changed')
    return scope_options(s['candidate'].model_dump(mode='json'), load_catalog())


@app.post('/sessions/{sid}/references', response_model=SessionView)
def reference_upload(sid: str, expected_version: int = Form(ge=1), files: list[UploadFile] = File()):
    s = repo.get(sid)
    if s['state'].value != 'editing' or len(s['versions']) != expected_version:
        raise VersionConflict('Reference uploads require the current editable version')
    if not 1 <= len(files) <= 3:
        raise HTTPException(422, 'Choose one to three screenshots')
    before = s['versions'][-1]['spec'].model_dump(mode='json')
    with TemporaryDirectory() as folder:
        try:
            paths = [save_screenshot(f.file, Path(folder), i) for i, f in enumerate(files)]
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc
        try:
            evidence = propose_theme(paths, before)
        except (ImportError, ValueError, RuntimeError) as exc:
            raise HTTPException(503, f'Reference analysis unavailable: {exc}') from exc
    repo.stage(sid, 'references', {**before, 'theme': evidence['theme']}, evidence, expected_version)
    return session_view(sid)


@app.post('/sessions/{sid}/{kind}/{decision}', response_model=SessionView)
def resolve_proposal(sid: str, kind: Literal['impact', 'references', 'style'],
                     decision: Literal['confirm', 'cancel'], body: ProposalDecision):
    repo.decide(sid, kind, body.proposal_id, body.expected_version, decision == 'confirm')
    return session_view(sid)


# ---- 6.1 proposal: submit, withdraw, reopen (client; the session id is the client's capability) ----
@app.post('/sessions/{sid}/submit')
def submit(sid: str, body: SubmitIn):
    """Freeze the version as an immutable submission and lock the session (409 on any later edit)."""
    try:
        sub = submissions.submit(sid, body.expected_version, body.reviewed, body.sector)
    except KeyError as exc:
        if isinstance(exc, UnknownSession):
            raise
        raise HTTPException(409, str(exc.args[0])) from exc
    return {'session': session_view(sid), 'submission': client_view(sub)}


@app.post('/sessions/{sid}/withdraw')
def withdraw(sid: str, body: ExpectedVersion):
    """Only before the company starts the review. The session goes back to editing."""
    sub = submissions.withdraw(sid, body.expected_version)
    return {'session': session_view(sid), 'submission': client_view(sub)}


@app.post('/sessions/{sid}/reopen', response_model=SessionView)
def reopen(sid: str, body: ExpectedVersion):
    """After 'request changes' or 'decline': edit again, then send a new submission."""
    submissions.reopen(sid, body.expected_version)
    return session_view(sid)


@app.get('/sessions/{sid}/submission')
def my_submission(sid: str):
    """The latest submission of this session as the client sees it (null before the first send)."""
    return client_view(submissions.for_session(sid))


@app.get('/sessions/{sid}/submission/export.json')
def export_my_submission(sid: str):
    sub = submissions.for_session(sid)
    if sub is None:
        raise HTTPException(409, 'This project has not been sent yet')
    return JSONResponse(export_proposal(sub, 'client'),
                        headers={'Content-Disposition': f'attachment; filename="mudrik-proposal-v{sub["version"]}.json"'})


# ---- 6.3 studio sign-in -------------------------------------------------------------------------
@app.post('/auth/login')
def login(body: LoginIn):
    token, who = accounts.login(body.email, body.password)
    return {'token': token, 'email': who.email, 'company_id': who.company_id, 'role': who.role}


def reviewer(authorization: str | None = Header(default=None)) -> Principal:
    # Tenant isolation is enforced in every store call below: each one filters by who.company_id.
    return accounts.verify(authorization)


# ---- 6.2 company dashboard (every route is scoped to the signed-in reviewer's company) -----------
@app.get('/company/profile')
def company_profile(who: Principal = Depends(reviewer)):
    c = companies.get(who.company_id)
    return {'id': c['id'], 'sectors': c['sectors'], 'profile': c['profile'], 'catalog_source': c['catalog_source'],
            'catalog_count': len(c['catalog']), 'rates': c['rates'], 'past_projects': c['past_projects'],
            'reviewer': who.email}


@app.get('/company/catalog')
def company_catalog(who: Principal = Depends(reviewer)):
    return companies.get(who.company_id)['catalog']


@app.post('/company/catalog/import')
def import_catalog(file: UploadFile = File(), who: Principal = Depends(reviewer)):
    try:
        return companies.import_catalog(who.company_id, file.file.read(), file.filename or 'catalog.csv')
    except CatalogImportError as exc:
        raise HTTPException(422, {'message': 'Nothing was imported', 'errors': exc.errors[:50]}) from exc


@app.post('/company/rates')
def update_rates(body: RatesIn, who: Principal = Depends(reviewer)):
    return companies.set_rates(who.company_id, [r.model_dump() for r in body.rates])


@app.get('/company/submissions')
def inbox(sector: Literal['app_maker', 'real_estate'] | None = None, who: Principal = Depends(reviewer)):
    return submissions.inbox(who.company_id, sector)


@app.get('/company/submissions/{sub_id}')
def submission_detail(sub_id: str, who: Principal = Depends(reviewer)):
    return submissions.get(who.company_id, sub_id)


@app.post('/company/submissions/{sub_id}/start')
def start_review(sub_id: str, who: Principal = Depends(reviewer)):
    """Opening a submission starts the review: from now on the client can no longer withdraw."""
    return submissions.start_review(who.company_id, sub_id)


@app.post('/company/submissions/{sub_id}/decision')
def decide(sub_id: str, body: DecisionIn, who: Principal = Depends(reviewer)):
    return submissions.decide(who.company_id, who.email, sub_id, body.decision, body.reason,
                              [c.model_dump() for c in body.comments],
                              body.estimate_override.model_dump() if body.estimate_override else None)


@app.get('/company/submissions/{sub_id}/export.json')
def export_submission(sub_id: str, who: Principal = Depends(reviewer)):
    sub = submissions.get(who.company_id, sub_id)
    return JSONResponse(export_proposal(sub, 'company'),
                        headers={'Content-Disposition': f'attachment; filename="mudrik-submission-{sub_id[:8]}.json"'})
