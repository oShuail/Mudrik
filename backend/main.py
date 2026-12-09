"""Mudrik API. Run from repo root: python -m uvicorn backend.main:app --reload

Storage: DATABASE_URL (Supabase Postgres) or, when it is not set, a local SQLite file
(backend/db/schema.py). Accounts: clients sign up; studio accounts are made by the team
(scripts/create_studio.py). Every project route checks that the signed-in client owns the project;
every /company route only returns the signed-in studio's data.

Errors: 401 not signed in, 403 wrong role, 404 unknown (or not yours), 409 invalid state or stale
version, 422 invalid payload.
"""
import os
import threading
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Literal

from backend.settings import load_env_file

load_env_file()  # .env in the repo root (DATABASE_URL and secrets for this machine), if present

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from backend.api_models import (AdminIn, CompanyApplyIn, CompanyDecisionIn, ContextIn, DecisionIn, ExpectedVersion, IntakeIn, LoginIn, MessageView, PastProjectIn, PatchIn,
                                ProfileIn, ProposalDecision, RatesIn, SessionView, SignupIn, SubmitIn, VersionInfo,
                                VersionList)
from backend.db.schema import make_engine
from backend.orchestrator import apply_component_patch, handle_message
from backend.repository import SqlRepository, UnknownSession, UnknownVersion, VersionConflict, load_fixture_spec
from backend.schemas import AppSpec, MessageIn, SessionOut
from backend.rules.impact import scope_options, scope_report
from backend.services.auth import AccountError, Accounts, AuthError, Forbidden, Principal
from backend.services.clients import AccessEnded, ClientBook
from backend.services.company import CatalogImportError, CompanyStore, UnknownCompany, context_text
from backend.services.export import export_proposal
from backend.services.proposals import (DecisionInvalid, NotReviewed, SubmissionStore, UnknownSubmission,
                                        client_view)
from backend.services.reference import analyse_early_references, propose_theme, save_screenshot
from backend.services.spec_builder import load_catalog
from backend.services.llm import get_llm
from backend.services.patch import PatchRejected
from backend.state_machine import LOCKED, TransitionError
from backend.real_estate.api import make_router
from backend.real_estate.data import RealEstateUnavailable

app = FastAPI(title='Mudrik', version='0.3.0')
app.add_middleware(CORSMiddleware, allow_origins=[os.getenv('FRONTEND_ORIGIN', 'http://localhost:3000')],
                   allow_methods=['GET', 'POST', 'DELETE'], allow_headers=['*'])
engine = make_engine()


def _warm_change_classifier() -> None:
    """Build the change classifier now if this machine has no weights (about 2 s, in the background), so the
    first edit message doesn't wait for it. Any failure is reported by the first edit, not here."""
    if os.getenv('MUDRIK_SKIP_WARMUP'):
        return
    def build():
        try:
            from ml.inference.change import default_dir
            default_dir()
        except Exception:   # noqa: BLE001  (optional warm-up)
            pass
    threading.Thread(target=build, daemon=True).start()


_warm_change_classifier()
repo = SqlRepository(engine)
companies = CompanyStore(engine)
submissions = SubmissionStore(repo, companies, engine)
accounts = Accounts(engine)
clients_book = ClientBook(engine)
llm_factory = get_llm  # replaced in tests; provider chosen by MUDRIK_LLM_PROVIDER


def _session_catalog(sid: str):
    """The catalog (and rate) of the studio this project is for; scope, impact and chat price with it."""
    _, company_id = repo.owner(sid)
    return companies.catalog_for(company_id) if company_id else load_catalog()


repo.catalog_for = _session_catalog


# ---- errors ---------------------------------------------------------------------------------------
@app.exception_handler(UnknownSession)
def _unknown_session(_: Request, __: UnknownSession):
    return JSONResponse(status_code=404, content={'detail': 'Unknown project'})


@app.exception_handler(UnknownVersion)
def _unknown_version(_: Request, exc: UnknownVersion):
    return JSONResponse(status_code=404, content={'detail': f'Unknown version {exc.args[0]}'})


@app.exception_handler(UnknownCompany)
def _unknown_company(_: Request, __: UnknownCompany):
    return JSONResponse(status_code=404, content={'detail': 'Unknown studio'})


@app.exception_handler(PatchRejected)
def _rejected(_: Request, exc: PatchRejected):
    return JSONResponse(status_code=422, content={'detail': str(exc)})


@app.exception_handler(UnknownSubmission)
def _unknown_submission(_: Request, __: UnknownSubmission):
    return JSONResponse(status_code=404, content={'detail': 'Unknown submission'})


@app.exception_handler(AuthError)
def _auth(_: Request, exc: AuthError):
    return JSONResponse(status_code=401, content={'detail': str(exc)}, headers={'WWW-Authenticate': 'Bearer'})


@app.exception_handler(AccessEnded)
@app.exception_handler(Forbidden)
def _forbidden(_: Request, exc: Exception):
    return JSONResponse(status_code=403, content={'detail': str(exc)})


@app.exception_handler(NotReviewed)
@app.exception_handler(DecisionInvalid)
@app.exception_handler(AccountError)
def _invalid(_: Request, exc: ValueError):
    return JSONResponse(status_code=422, content={'detail': str(exc)})


@app.exception_handler(VersionConflict)
@app.exception_handler(TransitionError)
def _conflict(_: Request, exc: ValueError):
    return JSONResponse(status_code=409, content={'detail': str(exc)})


# ---- who is calling --------------------------------------------------------------------------------
def client(authorization: str | None = Header(default=None)) -> Principal:
    who = accounts.verify(authorization)
    if who.role != 'client':
        raise Forbidden('Studio accounts review proposals; projects belong to client accounts')
    return who


def owned(sid: str, request: Request, who: Principal = Depends(client)) -> Principal:
    """The project must belong to the signed-in client. Someone else's project answers 404, and so
    does a real estate brief on the App Maker routes (briefs have their own routes, /briefs). When the
    company ended this client's access, the client can still read the project but not change it."""
    client_id, company_id = repo.owner(sid)
    if client_id != who.user_id or repo.sector(sid) != 'app_maker':
        raise UnknownSession(sid)
    if request.method != 'GET':
        clients_book.check(company_id, who.user_id)
    return who


def studio(authorization: str | None = Header(default=None)) -> Principal:
    who = accounts.verify(authorization)
    if not who.is_studio:
        raise Forbidden('Sign in with a studio account')
    return who


def mudrik_admin(authorization: str | None = Header(default=None)) -> Principal:
    who = accounts.verify(authorization)
    if not who.is_mudrik:
        raise Forbidden('Only Mudrik admins')
    return who


def studio_admin(who: Principal = Depends(studio)) -> Principal:
    if who.role != 'admin':
        raise Forbidden('Only the studio admin can change the studio setup')
    return who


re_router, briefs = make_router(repo=repo, companies=companies, submissions=submissions, engine=engine,
                                client_dep=client, studio_dep=studio, studio_admin_dep=studio_admin,
                                unknown_session=UnknownSession, clients=clients_book)
app.include_router(re_router)


@app.exception_handler(RealEstateUnavailable)
def _re_unavailable(_: Request, exc: RealEstateUnavailable):
    return JSONResponse(status_code=503, content={'detail': f'Real estate is unavailable: {exc}'})


def session_view(sid: str) -> SessionView:
    session = repo.get(sid)
    latest = session['versions'][-1] if session['versions'] else None
    company_id = session.get('company_id')
    studio_info = None
    if company_id:
        c = companies.get(company_id)
        studio_info = {'slug': c['slug'], 'name': c['name']}
    return SessionView(id=sid, state=session['state'].value, spec=latest['spec'] if latest else None,
                       version=latest['version'] if latest else None, mode=session['mode'],
                       pending=session.get('pending'), studio=studio_info)


@app.get('/health')
def health():
    return {'status': 'ok', 'storage': engine.dialect.name}


# ---- accounts ---------------------------------------------------------------------------------------
@app.post('/auth/signup', status_code=201)
def signup(body: SignupIn):
    """Clients sign up themselves. Studio accounts are created by the Mudrik team."""
    token, who = accounts.signup_client(body.email, body.password, body.name)
    return {'token': token, 'user': _user(who)}


@app.post('/auth/login')
def login(body: LoginIn):
    token, who = accounts.login(body.email, body.password)
    return {'token': token, 'user': _user(who)}


@app.get('/auth/me')
def me(authorization: str | None = Header(default=None)):
    return _user(accounts.verify(authorization))


def _user(who: Principal) -> dict:
    out = {'id': who.user_id, 'email': who.email, 'name': who.name, 'role': who.role, 'company_id': who.company_id}
    if who.company_id:
        c = companies.get(who.company_id)
        out['studio'], out['studio_status'] = c['name'], c['status']
    return out


# ---- studios a client can work with ---------------------------------------------------------------
@app.get('/studios')
def list_studios():
    return companies.public_list()


@app.get('/studios/{slug}')
def get_studio(slug: str):
    c = companies.by_slug(slug, open_only=True)
    return {'slug': c['slug'], 'name': c['name'], 'sector': c['sector'], 'summary': c['context']['summary']}


# ---- a company applies; it waits for a Mudrik admin --------------------------------------------------
@app.post('/companies/apply', status_code=201)
def apply_company(body: CompanyApplyIn):
    """A company applies with its first admin account. It can sign in and set itself up at once, and
    clients see it only after a Mudrik admin accepts it."""
    try:
        cid = companies.create_company(body.company_name, body.slug, body.sector, status='pending', application={
            'admin_name': body.admin_name, 'admin_email': body.admin_email.strip().lower(), 'phone': body.phone,
            'website': body.website, 'commercial_registration': body.commercial_registration,
            'description': body.description})
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    try:
        accounts.create_user(body.admin_email, body.password, 'admin', body.admin_name, company_id=cid)
    except AccountError:
        companies.delete_unused(cid)
        raise
    token, who = accounts.login(body.admin_email, body.password)
    return {'token': token, 'user': _user(who)}


# ---- client projects -------------------------------------------------------------------------------
@app.get('/me/sessions')
def my_sessions(who: Principal = Depends(client)):
    out, ended = [], clients_book.ended_for(who.user_id)
    for s in repo.list_for_client(who.user_id):
        latest = s['versions'][-1] if s['versions'] else None
        sector = s.get('sector', 'app_maker')
        name = ((latest['spec'].meta.title if sector == 'real_estate' else latest['spec'].meta.name) or '') if latest else ''
        c = companies.get(s['company_id']) if s.get('company_id') else None
        out.append({'id': s['id'], 'sector': sector, 'state': s['state'].value, 'mode': s['mode'],
                    'created_at': s['created_at'], 'version': latest['version'] if latest else None,
                    'app_name': name, 'studio': {'slug': c['slug'], 'name': c['name']} if c else None,
                    'access': 'ended' if s.get('company_id') in ended else 'active'})
    return out


def _studio_id(slug: str) -> str:
    return companies.by_slug(slug, open_only=True)['id']


@app.post('/sessions', response_model=SessionOut, status_code=201)
def create_session(body: IntakeIn | None = None, who: Principal = Depends(client)):
    """Test fixture only (the hand-written coffee spec as v1). Off unless MUDRIK_ENABLE_FIXTURE=1:
    real projects start from the chat."""
    if os.getenv('MUDRIK_ENABLE_FIXTURE') != '1':
        raise HTTPException(404, 'Not found')
    company_id = _studio_id(body.studio) if body else next((c for c in companies.ids() if companies.is_open(companies.get(c))), None)
    clients_book.check(company_id, who.user_id)
    s = repo.create(load_fixture_spec(), mode='fixture', client_id=who.user_id, company_id=company_id)
    return SessionOut(id=s['id'], state=s['state'].value, spec=s['versions'][-1]['spec'], mode='fixture')


@app.post('/sessions/intake', response_model=SessionView, status_code=201)
def create_intake_session(body: IntakeIn, who: Principal = Depends(client)):
    """A new project with one studio, in intake; the first prototype comes from chat (3.3)."""
    c = companies.by_slug(body.studio, open_only=True)
    if c['sector'] != 'app_maker':
        raise HTTPException(422, 'This company is a design office: start a villa brief instead (POST /briefs)')
    clients_book.check(c['id'], who.user_id)
    s = repo.create(None, mode='live', client_id=who.user_id, company_id=c['id'])
    return session_view(s['id'])


@app.get('/sessions/{sid}', response_model=SessionView)
def get_session(sid: str, _: Principal = Depends(owned)):
    return session_view(sid)


@app.get('/sessions/{sid}/messages')
def get_messages(sid: str, _: Principal = Depends(owned)):
    """The project's chat, oldest first, so the workspace shows it again after a reload. Only what the
    client and the assistant said, with the route and the choices offered; never prompts or model output."""
    return {'messages': [{'role': m['role'], 'text': m['text'], 'route': m.get('route'), 'choices': m.get('choices') or [],
                          'directions': m.get('directions') or [],
                          'selected_component_id': m.get('selected_component_id'), 'created_at': m.get('created_at')}
                         for m in repo.get(sid)['messages'] if m['role'] in ('client', 'assistant')]}


def _spec(sid: str, version: int | None = None):
    if version is not None:
        return repo.get_version(sid, version)['spec']
    spec = repo.latest_spec(sid)
    if spec is None:
        raise HTTPException(409, 'This project has no prototype yet')
    return spec


@app.get('/sessions/{sid}/spec', response_model=AppSpec)
def get_spec(sid: str, version: int | None = Query(default=None, ge=1), _: Principal = Depends(owned)):
    return _spec(sid, version)


@app.get('/sessions/{sid}/versions', response_model=VersionList)
def list_versions(sid: str, _: Principal = Depends(owned)):
    versions = repo.list_versions(sid)
    return VersionList(session_id=sid, latest=versions[-1]['version'] if versions else None,
                       versions=[VersionInfo.model_validate({k: v[k] for k in VersionInfo.model_fields})
                                 for v in versions])


@app.post('/sessions/{sid}/undo', response_model=SessionView)
def undo(sid: str, body: ExpectedVersion, _: Principal = Depends(owned)):
    repo.undo(sid, body.expected_version)
    return session_view(sid)


@app.post('/sessions/{sid}/versions/{version}/restore', response_model=SessionView)
def restore(sid: str, version: int, body: ExpectedVersion, _: Principal = Depends(owned)):
    repo.restore(sid, version, body.expected_version)
    return session_view(sid)


@app.post('/sessions/{sid}/messages', response_model=MessageView)
def message(sid: str, body: MessageIn, _: Principal = Depends(owned)):
    with repo.message_turn(sid):
        view = handle_message(repo, sid, body, llm_factory)
    return MessageView(**{**view.model_dump(), 'studio': session_view(sid).studio})


@app.post('/sessions/{sid}/patch', response_model=SessionView)
def patch_component(sid: str, body: PatchIn, _: Principal = Depends(owned)):
    """Apply a ready-made RFC 6902 patch to one component's props. Rejected patches return 422 and
    leave the version unchanged."""
    state = repo.get(sid)['state']
    if state in LOCKED:  # 6.1: check the lock before validating the patch
        raise VersionConflict(f'Session is {state.value}; it cannot be edited until the studio responds')
    apply_component_patch(repo, sid, body.selected_component_id, body.patch, body.expected_version, body.summary)
    return session_view(sid)


@app.get('/sessions/{sid}/scope')
def get_scope(sid: str, _: Principal = Depends(owned)):
    spec = _spec(sid).model_dump(mode='json')
    return scope_report(spec, _session_catalog(sid))


@app.post('/sessions/{sid}/impact/options')
def cheaper_options(sid: str, body: ProposalDecision, _: Principal = Depends(owned)):
    s = repo.get(sid)
    pending = s.get('pending') or {}
    if (pending.get('kind') != 'impact' or pending.get('id') != body.proposal_id
            or len(s['versions']) != body.expected_version):
        raise VersionConflict('The impact proposal has changed')
    return scope_options(s['candidate'].model_dump(mode='json'), _session_catalog(sid))


@app.post('/sessions/{sid}/references', response_model=SessionView)
def reference_upload(sid: str, expected_version: int | None = Form(default=None, ge=1), files: list[UploadFile] = File(),
                     _: Principal = Depends(owned)):
    """Reference screenshots become a theme proposal the client confirms. Before the first prototype exists
    (intake or clarifying) there is no theme to change yet: the measured look is kept with the session and
    proposed together with the first prototype."""
    s = repo.get(sid)
    if not 1 <= len(files) <= 3:
        raise HTTPException(422, 'Choose one to three screenshots')
    if s['state'].value in ('intake', 'clarifying'):
        if s.get('sector', 'app_maker') != 'app_maker':
            raise HTTPException(422, 'Reference screenshots are for app projects')
        try:
            with repo.message_turn(sid):
                analyse_early_references(repo, sid, [f.file for f in files])
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc
        except (ImportError, RuntimeError) as exc:
            raise HTTPException(503, f'Reference analysis unavailable: {exc}') from exc
        return session_view(sid)
    if expected_version is None or s['state'].value != 'editing' or len(s['versions']) != expected_version:
        raise VersionConflict('Reference uploads require the current editable version')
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
                     decision: Literal['confirm', 'cancel'], body: ProposalDecision, _: Principal = Depends(owned)):
    repo.decide(sid, kind, body.proposal_id, body.expected_version, decision == 'confirm')
    return session_view(sid)


# ---- 6.1 proposal: submit, withdraw, reopen ----------------------------------------------------------
@app.post('/sessions/{sid}/submit')
def submit(sid: str, body: SubmitIn, _: Principal = Depends(owned)):
    """Freeze the version as an immutable submission to the project's studio and lock the project."""
    sub = submissions.submit(sid, body.expected_version, body.reviewed)
    return {'session': session_view(sid), 'submission': client_view(sub)}


@app.post('/sessions/{sid}/withdraw')
def withdraw(sid: str, body: ExpectedVersion, _: Principal = Depends(owned)):
    """Only before the studio starts the review. The project goes back to editing."""
    sub = submissions.withdraw(sid, body.expected_version)
    return {'session': session_view(sid), 'submission': client_view(sub)}


@app.post('/sessions/{sid}/reopen', response_model=SessionView)
def reopen(sid: str, body: ExpectedVersion, _: Principal = Depends(owned)):
    """After 'request changes' or 'decline': edit again, then send a new submission."""
    submissions.reopen(sid, body.expected_version)
    return session_view(sid)


@app.get('/sessions/{sid}/submission')
def my_submission(sid: str, _: Principal = Depends(owned)):
    """The latest submission of this project as the client sees it (null before the first send)."""
    return client_view(submissions.for_session(sid))


@app.get('/sessions/{sid}/submission/export.json')
def export_my_submission(sid: str, _: Principal = Depends(owned)):
    sub = submissions.for_session(sid)
    if sub is None:
        raise HTTPException(409, 'This project has not been sent yet')
    return JSONResponse(export_proposal(sub, 'client'),
                        headers={'Content-Disposition': f'attachment; filename="mudrik-proposal-v{sub["version"]}.json"'})


# ---- 6.2 studio dashboard (every route is scoped to the signed-in studio) -----------------------------
@app.get('/company/profile')
def company_profile(who: Principal = Depends(studio)):
    c = companies.get(who.company_id)
    return {'id': c['id'], 'slug': c['slug'], 'name': c['name'], 'sector': c['sector'], 'status': c['status'],
            'review': c['review'], 'context': c['context'], 'profile': c['profile'],
            'catalog_source': c['catalog_source'], 'catalog_count': len(c['catalog']), 'rates': c['rates'],
            'past_projects': c['past_projects'], 'settings': c['settings'], 'reviewer': who.email, 'role': who.role}


@app.get('/company/context')
def company_context(who: Principal = Depends(studio)):
    return companies.get(who.company_id)['context']


@app.post('/company/context')
def update_company_context(body: ContextIn, who: Principal = Depends(studio_admin)):
    try:
        return companies.set_context(who.company_id, body.model_dump())
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc


@app.get('/company/catalog')
def company_catalog(who: Principal = Depends(studio)):
    return companies.get(who.company_id)['catalog']


@app.post('/company/catalog/import')
def import_catalog(file: UploadFile = File(), who: Principal = Depends(studio_admin)):
    try:
        return companies.import_catalog(who.company_id, file.file.read(), file.filename or 'catalog.csv')
    except CatalogImportError as exc:
        raise HTTPException(422, {'message': 'Nothing was imported', 'errors': exc.errors[:50]}) from exc


@app.post('/company/rates')
def update_rates(body: RatesIn, who: Principal = Depends(studio_admin)):
    try:
        return companies.set_rates(who.company_id, [r.model_dump() for r in body.rates])
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc


@app.post('/company/profile')
def update_profile(body: ProfileIn, who: Principal = Depends(studio_admin)):
    return companies.set_profile(who.company_id, body.model_dump(exclude_none=True))


@app.post('/company/past-projects', status_code=201)
def add_past_project(body: PastProjectIn, who: Principal = Depends(studio_admin)):
    try:
        return companies.add_past_project(who.company_id, body.model_dump())
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc


@app.delete('/company/past-projects/{project_id}', status_code=204)
def remove_past_project(project_id: str, who: Principal = Depends(studio_admin)):
    companies.remove_past_project(who.company_id, project_id)


# ---- the company's clients and its own work ------------------------------------------------------------
class AccessIn(BaseModel):
    model_config = ConfigDict(extra='forbid')
    access: Literal['active', 'ended']
    note: str = Field('', max_length=500)


@app.get('/company/clients')
def company_clients(who: Principal = Depends(studio)):
    return clients_book.clients(who.company_id)


@app.post('/company/clients/{client_id}/access')
def client_access(client_id: str, body: AccessIn, who: Principal = Depends(studio_admin)):
    """End a client's access when the work is done (the client keeps read-only access to the projects), or
    give it back."""
    try:
        return clients_book.set_access(who.company_id, client_id, body.access, body.note, who.email)
    except KeyError:
        raise HTTPException(404, 'No client with a project at this company') from None


def _public_works(c: dict) -> list[dict]:
    if c['sector'] == 'real_estate':
        return [{k: v for k, v in w.items() if k != 'demo_data'} for w in clients_book.works(c['id'])]
    return [{'id': p['id'], 'title': p['title'], 'category': p['category'], 'description': p['description'],
             'platforms': p['platforms'], 'duration_weeks': p.get('duration_weeks'), 'features': len(p['features'])}
            for p in c['past_projects']]


@app.get('/studios/{slug}/works')
def studio_works(slug: str):
    """A company's own work for its start page: villas for a design office, past apps for a studio."""
    return _public_works(companies.by_slug(slug, open_only=True))


@app.get('/studios/{slug}/works/{work_id}/image')
def studio_work_image(slug: str, work_id: str):
    c = companies.by_slug(slug, open_only=True)
    try:
        data, kind = clients_book.image(c['id'], work_id)
    except KeyError:
        raise HTTPException(404, 'No photo') from None
    return Response(content=data, media_type=kind, headers={'Cache-Control': 'public, max-age=300'})


@app.get('/company/works')
def company_works(who: Principal = Depends(studio)):
    return clients_book.works(who.company_id)


@app.post('/company/works', status_code=201)
def add_work(body: dict, who: Principal = Depends(studio_admin)):
    try:
        return clients_book.save_work(who.company_id, body)
    except (ValueError, ValidationError) as exc:
        raise HTTPException(422, str(exc)) from exc


@app.post('/company/works/{work_id}')
def edit_work(work_id: str, body: dict, who: Principal = Depends(studio_admin)):
    try:
        return clients_book.save_work(who.company_id, body, work_id)
    except KeyError:
        raise HTTPException(404, 'No such work') from None
    except (ValueError, ValidationError) as exc:
        raise HTTPException(422, str(exc)) from exc


@app.delete('/company/works/{work_id}', status_code=204)
def remove_work(work_id: str, who: Principal = Depends(studio_admin)):
    try:
        clients_book.remove_work(who.company_id, work_id)
    except KeyError:
        raise HTTPException(404, 'No such work') from None


@app.post('/company/works/{work_id}/image', status_code=204)
def work_image(work_id: str, file: UploadFile = File(), who: Principal = Depends(studio_admin)):
    try:
        clients_book.set_image(who.company_id, work_id, file.file.read(3_000_001), file.content_type or '')
    except KeyError:
        raise HTTPException(404, 'No such work') from None
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc


@app.get('/company/submissions')
def inbox(sector: Literal['app_maker', 'real_estate'] | None = None, who: Principal = Depends(studio)):
    return submissions.inbox(who.company_id, sector)


@app.get('/company/submissions/{sub_id}')
def submission_detail(sub_id: str, who: Principal = Depends(studio)):
    return submissions.get(who.company_id, sub_id)


@app.post('/company/submissions/{sub_id}/start')
def start_review(sub_id: str, who: Principal = Depends(studio)):
    """Opening a submission starts the review: from now on the client can no longer withdraw."""
    return submissions.start_review(who.company_id, sub_id)


@app.post('/company/submissions/{sub_id}/decision')
def decide(sub_id: str, body: DecisionIn, who: Principal = Depends(studio)):
    return submissions.decide(who.company_id, who.email, sub_id, body.decision, body.reason,
                              [c.model_dump() for c in body.comments],
                              body.estimate_override.model_dump() if body.estimate_override else None)


@app.get('/company/submissions/{sub_id}/export.json')
def export_submission(sub_id: str, who: Principal = Depends(studio)):
    sub = submissions.get(who.company_id, sub_id)
    return JSONResponse(export_proposal(sub, 'company'),
                        headers={'Content-Disposition': f'attachment; filename="mudrik-submission-{sub_id[:8]}.json"'})


# ---- Mudrik admin dashboard ------------------------------------------------------------------------
@app.get('/admin/overview')
def admin_overview(_: Principal = Depends(mudrik_admin)):
    from sqlalchemy import func, select
    from backend.db import schema as db
    with engine.connect() as conn:
        count = lambda q: conn.execute(q).scalar() or 0  # noqa: E731
        clients = count(select(func.count()).select_from(db.users).where(db.users.c.role == 'client'))
        projects = count(select(func.count()).select_from(db.sessions))
        sent = count(select(func.count()).select_from(db.submissions))
    by_status = {s: 0 for s in ('pending', 'approved', 'rejected')}
    for c in companies.list_all():
        by_status[c['status']] = by_status.get(c['status'], 0) + 1
    return {'companies': by_status, 'clients': clients, 'projects': projects, 'submissions': sent}


@app.get('/admin/companies')
def admin_companies(status: Literal['pending', 'approved', 'rejected'] | None = None,
                    _: Principal = Depends(mudrik_admin)):
    return companies.list_all(status)


@app.get('/admin/companies/{company_id}')
def admin_company(company_id: str, _: Principal = Depends(mudrik_admin)):
    c = companies.get(company_id)
    return {**{k: c[k] for k in ('id', 'slug', 'name', 'sector', 'status', 'created_at', 'review', 'application',
                                  'context', 'catalog_source', 'rates', 'profile')},
            'catalog': c['catalog'], 'past_projects': c['past_projects'], 'context_text': context_text(c),
            'users': accounts.list_users(company_id=company_id)}


@app.post('/admin/companies/{company_id}/decision')
def admin_decide(company_id: str, body: CompanyDecisionIn, who: Principal = Depends(mudrik_admin)):
    try:
        c = companies.decide(company_id, body.decision, body.reason, who.email)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    return {'id': c['id'], 'status': c['status'], 'review': c['review']}


@app.post('/admin/companies/{company_id}/context')
def admin_context(company_id: str, body: ContextIn, _: Principal = Depends(mudrik_admin)):
    companies.get(company_id)
    try:
        return companies.set_context(company_id, body.model_dump())
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc


@app.get('/admin/admins')
def admin_list(_: Principal = Depends(mudrik_admin)):
    return accounts.list_users(role='mudrik_admin')


@app.post('/admin/admins', status_code=201)
def admin_add(body: AdminIn, _: Principal = Depends(mudrik_admin)):
    who = accounts.create_user(body.email, body.password, 'mudrik_admin', body.name)
    return {'id': who.user_id, 'email': who.email, 'name': who.name, 'role': who.role}
