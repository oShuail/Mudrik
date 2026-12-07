"""3.1. Session lifecycle (build spec section 6). Plain code owns every transition; the LLM never does.

Edits inside the editing state append spec versions but do not change state, so there is no
EDITING -> EDITING transition here: ``move`` is only for real lifecycle steps.
"""
from enum import Enum


class State(str, Enum):
    INTAKE = 'intake'
    CLARIFYING = 'clarifying'
    GENERATING = 'generating'
    EDITING = 'editing'
    IMPACT = 'impact_confirm'
    DIAGNOSING = 'diagnosing'
    READY = 'ready'
    SUBMITTED = 'submitted'
    IN_REVIEW = 'in_review'
    APPROVED = 'approved'
    CHANGES = 'changes_requested'
    DECLINED = 'declined'
    WITHDRAWN = 'withdrawn'


ALLOWED: dict[State, set[State]] = {
    State.INTAKE: {State.CLARIFYING, State.GENERATING},
    State.CLARIFYING: {State.GENERATING},
    State.GENERATING: {State.EDITING, State.INTAKE},  # INTAKE: generation failed, keep collecting
    State.EDITING: {State.IMPACT, State.DIAGNOSING, State.READY},
    State.IMPACT: {State.EDITING},
    State.DIAGNOSING: {State.EDITING, State.IMPACT},
    State.READY: {State.SUBMITTED, State.EDITING},
    State.SUBMITTED: {State.IN_REVIEW, State.WITHDRAWN},
    State.IN_REVIEW: {State.APPROVED, State.CHANGES, State.DECLINED},
    State.CHANGES: {State.EDITING},
    State.WITHDRAWN: {State.EDITING},
    State.DECLINED: {State.EDITING},  # company default "reopen as draft" (build spec section 11)
    State.APPROVED: {State.EDITING},  # real estate: the client reopens an approved brief; it needs a new approval
}

# No spec change of any kind is accepted in these states; enforced by the API, not the UI.
LOCKED = {State.SUBMITTED, State.IN_REVIEW, State.APPROVED, State.DECLINED}

# States in which a committed spec version may be appended by a client edit, undo or restore.
EDITABLE = {State.EDITING}


class TransitionError(ValueError):
    """Raised for a transition the table does not allow. The API maps it to 409."""


def move(current: State, target: State) -> State:
    if target not in ALLOWED.get(current, set()):
        raise TransitionError(f'{current.value} cannot move to {target.value}')
    return target


def can_edit(state: State) -> bool:
    return state in EDITABLE
