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


class MessageView(SessionView):
    reply: str
    route: str
    choices: list[str] = Field(default_factory=list)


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
    """Send the proposal. ``reviewed`` is the 'I reviewed the features and screens' checkbox."""
    reviewed: bool
    sector: Literal['app_maker', 'real_estate'] = 'app_maker'


class CommentIn(_Strict):
    """A review comment pinned to one feature or screen of the submitted spec (or general)."""
    target_type: Literal['feature', 'screen', 'general']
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


class RateIn(_Strict):
    role: str = Field(min_length=1, max_length=60)
    hourly_rate_sar: float = Field(gt=0, le=10000)


class RatesIn(_Strict):
    rates: list[RateIn] = Field(min_length=1, max_length=30)
