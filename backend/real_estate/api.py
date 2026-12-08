"""Real estate API (design offices). Client routes under /briefs (a brief is a session with
sector='real_estate'); office routes reuse /company/submissions (same inbox and decisions) plus the
office settings and uploads below. Mounted by backend/main.py."""
from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, ConfigDict, Field

from backend.real_estate.data import available
from backend.real_estate.service import BriefService, UploadRejected
from backend.services.proposals import client_view


class _In(BaseModel):
    model_config = ConfigDict(extra='forbid')


class StartIn(_In):
    studio: str = Field(min_length=2, max_length=63)


class BriefMessageIn(_In):
    text: str = Field(min_length=1, max_length=4000)
    expected_version: int | None = None


class OptionIn(_In):
    message_id: int
    option_id: str = Field(min_length=1, max_length=80)
    expected_version: int | None = None


class VersionIn(_In):
    expected_version: int | None = None


class DesignIn(_In):
    design: Literal['modern', 'najdi', 'classic']
    expected_version: int | None = None


class ExpIn(_In):
    expected_version: int


class SubmitBriefIn(_In):
    expected_version: int
    reviewed: bool = False


class FeeIn(_In):
    method: Literal['percent_of_build', 'per_m2']
    rate: float = Field(gt=0, le=2000)


class OfficeSettingsIn(_In):
    design_fee: FeeIn | None = None
    services: str = Field('', max_length=1000)


def make_router(*, repo, companies, submissions, engine, client_dep, studio_dep, studio_admin_dep, unknown_session,
                clients=None):
    svc = BriefService(repo, companies, submissions, engine, clients)
    r = APIRouter()

    def owned_brief(sid: str, request: Request, who=Depends(client_dep)):
        client_id, company_id = repo.owner(sid)
        if client_id != who.user_id or repo.sector(sid) != 'real_estate':
            raise unknown_session(sid)
        if clients and request.method != 'GET':
            clients.check(company_id, who.user_id)  # the office ended this client's access: view only
        return who

    def need_data():
        ok, why = available()
        if not ok:
            raise HTTPException(503, f'Real estate is unavailable: {why}')

    @r.get('/real-estate/health')
    def health():
        ok, why = available()
        return {'available': ok, 'reason': why}

    @r.post('/briefs', status_code=201)
    def start(body: StartIn, who=Depends(client_dep)):
        need_data()
        c = companies.by_slug(body.studio, open_only=True)
        if c['sector'] != 'real_estate':
            raise HTTPException(422, 'This company builds apps; start an app project instead')
        if clients:
            clients.check(c['id'], who.user_id)
        return svc.start(who.user_id, c['id'])

    @r.get('/briefs/{sid}')
    def get_brief(sid: str, _=Depends(owned_brief)):
        return svc.view(sid)

    @r.post('/briefs/{sid}/messages')
    def message(sid: str, body: BriefMessageIn, _=Depends(owned_brief)):
        need_data()
        try:
            return svc.message(sid, body.text, body.expected_version)
        except ValueError as exc:
            if type(exc) is ValueError:
                raise HTTPException(422, str(exc)) from exc
            raise

    @r.post('/briefs/{sid}/options')
    def option(sid: str, body: OptionIn, _=Depends(owned_brief)):
        return svc.pick_option(sid, body.message_id, body.option_id, body.expected_version)

    @r.post('/briefs/{sid}/impact/{proposal_id}/{decision}')
    def impact(sid: str, proposal_id: str, decision: Literal['confirm', 'cancel'], body: VersionIn, _=Depends(owned_brief)):
        return svc.decide_impact(sid, proposal_id, decision == 'confirm', body.expected_version)

    @r.post('/briefs/{sid}/design')
    def design(sid: str, body: DesignIn, _=Depends(owned_brief)):
        """Pick one of the house options; the client can switch any time while editing."""
        return svc.choose_design(sid, body.design, body.expected_version)

    @r.post('/briefs/{sid}/undo')
    def undo(sid: str, body: VersionIn, _=Depends(owned_brief)):
        repo.undo(sid, body.expected_version)
        return svc.view(sid)

    @r.post('/briefs/{sid}/versions/{version}/restore')
    def restore(sid: str, version: int, body: VersionIn, _=Depends(owned_brief)):
        repo.restore(sid, version, body.expected_version)
        return svc.view(sid)

    @r.post('/briefs/{sid}/uploads')
    async def upload(sid: str, kind: Literal['sketch', 'photo'] = Form(...), expected_version: int | None = Form(None),
                     file: UploadFile = File(...), _=Depends(owned_brief)):
        data = await file.read(5 * 1024 * 1024 + 1)
        try:
            return svc.upload(sid, kind, file.filename or kind, file.content_type or '', data, expected_version)
        except UploadRejected as exc:
            raise HTTPException(422, str(exc)) from exc

    @r.delete('/briefs/{sid}/uploads/{uid}')
    def remove_upload(sid: str, uid: str, expected_version: int | None = Query(None), _=Depends(owned_brief)):
        try:
            return svc.remove_upload(sid, uid, expected_version)
        except KeyError as exc:
            raise HTTPException(404, 'No such upload') from exc

    @r.get('/briefs/{sid}/uploads/{uid}')
    def get_upload(sid: str, uid: str, _=Depends(owned_brief)):
        try:
            ctype, data, name = svc.get_upload(sid, uid)
        except KeyError as exc:
            raise HTTPException(404, 'No such upload') from exc
        return Response(data, media_type=ctype, headers={'Cache-Control': 'private, max-age=3600'})

    @r.post('/briefs/{sid}/submit')
    def submit(sid: str, body: SubmitBriefIn, _=Depends(owned_brief)):
        sub = submissions.submit(sid, body.expected_version, body.reviewed)
        return {'brief': svc.view(sid), 'submission': client_view(sub)}

    @r.post('/briefs/{sid}/withdraw')
    def withdraw(sid: str, body: ExpIn, _=Depends(owned_brief)):
        sub = submissions.withdraw(sid, body.expected_version)
        return {'brief': svc.view(sid), 'submission': client_view(sub)}

    @r.post('/briefs/{sid}/reopen')
    def reopen(sid: str, body: VersionIn, _=Depends(owned_brief)):
        """After the office requested changes, declined, or approved (a new approval is needed)."""
        submissions.reopen(sid, body.expected_version)
        return svc.view(sid)

    # ---- the office --------------------------------------------------------------------------------------
    @r.post('/company/settings')
    def office_settings(body: OfficeSettingsIn, who=Depends(studio_admin_dep)):
        try:
            return companies.set_settings(who.company_id, body.model_dump())
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc

    @r.get('/company/submissions/{sub_id}/uploads/{uid}')
    def office_upload(sub_id: str, uid: str, who=Depends(studio_dep)):
        sub = submissions.get(who.company_id, sub_id)
        if sub.get('sector') != 'real_estate' or uid not in {u['id'] for u in sub['brief']['uploads']}:
            raise HTTPException(404, 'No such upload')
        try:
            ctype, data, _ = svc.get_upload(sub['session_id'], uid)
        except KeyError as exc:
            raise HTTPException(404, 'No such upload') from exc
        return Response(data, media_type=ctype, headers={'Cache-Control': 'private, max-age=3600'})

    return r, svc
