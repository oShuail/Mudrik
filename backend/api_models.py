"""3.1/3.4. HTTP request/response models that are not part of the frozen App Spec contract.

``backend/schemas.py`` stays the canonical App Spec; these models only wrap it for the API.
"""
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

from backend.schemas import AppSpec


class _Strict(BaseModel):
    model_config = ConfigDict(extra='forbid')


class SessionView(_Strict):
    """Session summary. ``spec`` is None only while an intake session has no first prototype yet."""
    id: str
    state: str
    spec: AppSpec | None
    version: int | None
    pending: dict | None = None
    mode: Literal['fixture', 'live'] = 'fixture'
    studio: dict | None = None  # {'slug', 'name'} of the studio this project is for


class MessageView(SessionView):
    reply: str
    route: str
    choices: list[str] = Field(default_factory=list)
    directions: list[dict] = Field(default_factory=list)   # look directions behind the choices (titles, theme)


class VersionInfo(_Strict):
    version: int
    parent_version: int | None
    change_summary: str
    change_type: str
    created_by: str
    restored_from: int | None
    created_at: str


class VersionList(_Strict):
    session_id: str
    latest: int | None
    versions: list[VersionInfo]


class ExpectedVersion(_Strict):
    """Optimistic concurrency: the version the client is looking at. Stale -> 409."""
    expected_version: int = Field(ge=1)


class ProposalDecision(ExpectedVersion):
    proposal_id: str = Field(min_length=1)


class PatchIn(_Strict):
    """Apply an already-written RFC 6902 patch to one selected component (scripted edits and,
    later, company-suggested edits). Free-text edits go through POST /messages instead."""
    selected_component_id: str = Field(min_length=1)
    patch: list[dict[str, Any]] = Field(min_length=1, max_length=20)
    expected_version: int = Field(ge=1)
    summary: str = Field(default='Edited component', min_length=1, max_length=200)


# ---- 6.1 / 6.2 / 6.3 -------------------------------------------------------------------------
class SubmitIn(ExpectedVersion):
    """Send the proposal to the project's studio. ``reviewed`` is the 'I reviewed the features and
    screens' checkbox."""
    reviewed: bool


class CommentIn(_Strict):
    """A review comment pinned to one feature or screen of the submitted spec (or general)."""
    target_type: Literal['feature', 'screen', 'general', 'floor', 'block', 'space']  # floor/block/space: real estate
    target_id: str = Field(default='', max_length=100)
    text: str = Field(min_length=1, max_length=2000)


class EstimateOverrideIn(_Strict):
    sar_min: float = Field(ge=0)
    sar_max: float = Field(ge=0)
    reason: str = Field(min_length=1, max_length=500)


class DecisionIn(_Strict):
    decision: Literal['approve', 'request_changes', 'decline']
    reason: str = Field(default='', max_length=2000)
    comments: list[CommentIn] = Field(default_factory=list, max_length=50)
    estimate_override: EstimateOverrideIn | None = None


class LoginIn(_Strict):
    email: str = Field(min_length=3, max_length=200)
    password: str = Field(min_length=1, max_length=200)


class SignupIn(LoginIn):
    name: str = Field(default='', max_length=200)


class IntakeIn(_Strict):
    """Which studio the new project is for (its link name, e.g. from /start/<studio>)."""
    studio: str = Field(min_length=1, max_length=64)


class ProfileIn(_Strict):
    minimum_project_sar: float | None = Field(default=None, ge=0)
    typical_timeline_weeks: list[int] | None = Field(default=None, min_length=2, max_length=2)
    integrations: list[str] | None = Field(default=None, max_length=40)


class PastProjectIn(_Strict):
    id: str = Field(pattern=r'^[a-z0-9_-]{1,64}$')
    title: str = Field(min_length=1, max_length=200)
    category: Literal['ordering', 'booking', 'listings']
    description: str = Field(default='', max_length=2000)
    features: list[str] = Field(default_factory=list, max_length=200)
    platforms: list[Literal['ios', 'android', 'web']] = Field(min_length=1)
    actual_hours: float | None = Field(default=None, gt=0)
    duration_weeks: float | None = Field(default=None, gt=0)


class RateIn(_Strict):
    role: str = Field(min_length=1, max_length=60)
    hourly_rate_sar: float = Field(gt=0, le=10000)


class RatesIn(_Strict):
    rates: list[RateIn] = Field(min_length=1, max_length=30)


# ---- companies apply; Mudrik admins decide -------------------------------------------------------
class CompanyApplyIn(_Strict):
    company_name: str = Field(min_length=2, max_length=200)
    slug: str = Field(pattern=r'^[a-z0-9][a-z0-9-]{1,62}$')
    sector: Literal['app_maker', 'real_estate']
    admin_name: str = Field(min_length=1, max_length=200)
    admin_email: str = Field(min_length=3, max_length=200)
    password: str = Field(min_length=8, max_length=200)
    phone: str = Field(default='', max_length=40)
    website: str = Field(default='', max_length=300)
    commercial_registration: str = Field(default='', max_length=40)
    description: str = Field(default='', max_length=2000)


class CompanyDecisionIn(_Strict):
    decision: Literal['approve', 'reject']
    reason: str = Field(default='', max_length=2000)


class ContextIn(_Strict):
    """What the company can and cannot build, for the AI chat (one item per line in the UI)."""
    summary: str = Field(default='', max_length=2000)
    can_do: list[str] = Field(default_factory=list, max_length=80)
    cannot_do: list[str] = Field(default_factory=list, max_length=80)
    notes: str = Field(default='', max_length=2000)


class AdminIn(_Strict):
    email: str = Field(min_length=3, max_length=200)
    name: str = Field(default='', max_length=200)
    password: str = Field(min_length=8, max_length=200)
