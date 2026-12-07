"""3.1 acceptance and behaviour: sessions, spec versions, undo/restore, state machine, errors."""
import pytest
from fastapi.testclient import TestClient

from backend.main import app, repo
from backend.repository import VersionConflict, load_fixture_spec
from backend.state_machine import LOCKED, State, TransitionError, can_edit, move

client = TestClient(app)


def new_session() -> dict:
    response = client.post('/sessions')
    assert response.status_code == 201
    return response.json()


def edit_title(sid: str, expected: int, label: str) -> None:
    """Append a version directly in the repository (the patch endpoint arrives with 3.4)."""
    spec = repo.latest_spec(sid).model_dump(mode='json')
    spec['screens'][0]['components'][0]['props']['label'] = label
    repo.append_version(sid, spec, f'label -> {label}', 'cosmetic', expected)


# ---- acceptance: /docs creates a session and returns its spec ----------
def test_fixture_session_returns_spec():
    body = new_session()
    assert body['mode'] == 'fixture' and body['state'] == 'editing'
    assert body['spec']['spec_version'] == 1
    assert client.get(f"/sessions/{body['id']}/spec").json() == body['spec']


def test_openapi_lists_endpoints():
    paths = client.get('/openapi.json').json()['paths']
    for path in ('/sessions', '/sessions/{sid}/spec', '/sessions/{sid}/messages',
                 '/sessions/{sid}/versions', '/sessions/{sid}/undo'):
        assert path in paths


# ---- versions -----------------------------------------------------------
def test_versions_are_append_only_and_undo_creates_new_version():
    sid = new_session()['id']
    edit_title(sid, 1, 'A')
    edit_title(sid, 2, 'B')
    undo = client.post(f'/sessions/{sid}/undo', json={'expected_version': 3})
    assert undo.status_code == 200
    assert undo.json()['version'] == 4
    assert undo.json()['spec']['screens'][0]['components'][0]['props']['label'] == 'A'
    # repeated undo keeps walking back instead of toggling
    again = client.post(f'/sessions/{sid}/undo', json={'expected_version': 4}).json()
    assert again['version'] == 5 and again['spec']['screens'][0]['components'][0]['props']['label'] == 'Bunn'
    versions = client.get(f'/sessions/{sid}/versions').json()
    assert [v['version'] for v in versions['versions']] == [1, 2, 3, 4, 5]
    assert [v['change_type'] for v in versions['versions']] == ['initial', 'cosmetic', 'cosmetic', 'undo', 'undo']
    # old versions are untouched
    v3 = client.get(f'/sessions/{sid}/spec', params={'version': 3}).json()
    assert v3['screens'][0]['components'][0]['props']['label'] == 'B' and v3['spec_version'] == 3


def test_restore_copies_old_version_into_new_one():
    sid = new_session()['id']
    edit_title(sid, 1, 'A')
    edit_title(sid, 2, 'B')
    restored = client.post(f'/sessions/{sid}/versions/2/restore', json={'expected_version': 3}).json()
    assert restored['version'] == 4
    assert restored['spec']['screens'][0]['components'][0]['props']['label'] == 'A'
    assert client.get(f'/sessions/{sid}/versions').json()['versions'][-1]['restored_from'] == 2


def test_stale_version_is_rejected_with_409():
    sid = new_session()['id']
    edit_title(sid, 1, 'A')
    response = client.post(f'/sessions/{sid}/undo', json={'expected_version': 1})
    assert response.status_code == 409
    assert len(client.get(f'/sessions/{sid}/versions').json()['versions']) == 2


def test_undo_with_nothing_to_undo_is_409():
    sid = new_session()['id']
    assert client.post(f'/sessions/{sid}/undo', json={'expected_version': 1}).status_code == 409


def test_invalid_spec_is_never_stored():
    sid = new_session()['id']
    spec = repo.latest_spec(sid).model_dump(mode='json')
    spec['navigation']['initial_screen_id'] = 'missing'
    with pytest.raises(ValueError):
        repo.append_version(sid, spec, 'bad', 'cosmetic', 1)
    assert len(repo.list_versions(sid)) == 1


def test_locked_session_rejects_edits_and_messages():
    sid = new_session()['id']
    repo.set_state(sid, State.READY)
    repo.set_state(sid, State.SUBMITTED)
    assert client.post(f'/sessions/{sid}/undo', json={'expected_version': 1}).status_code == 409
    assert client.post(f'/sessions/{sid}/messages', json={'text': 'ابي زر اصغر'}).status_code == 409
    with pytest.raises(VersionConflict):
        repo.append_version(sid, load_fixture_spec(), 'x', 'cosmetic', 1)


# ---- errors -------------------------------------------------------------
def test_unknown_session_and_version_are_404():
    assert client.get('/sessions/missing/spec').status_code == 404
    sid = new_session()['id']
    assert client.get(f'/sessions/{sid}/spec', params={'version': 9}).status_code == 404


def test_invalid_payload_is_422():
    sid = new_session()['id']
    assert client.post(f'/sessions/{sid}/messages', json={'text': ''}).status_code == 422
    assert client.post(f'/sessions/{sid}/undo', json={}).status_code == 422


# ---- messages -----------------------------------------------------------
def test_message_without_selection_is_explicitly_unrouted(monkeypatch):
    def missing(text):
        raise FileNotFoundError('No change classifier')
    monkeypatch.setattr('backend.orchestrator.predict_change', missing)
    sid = new_session()['id']
    body = client.post(f'/sessions/{sid}/messages', json={'text': 'ابي زر اصغر'}).json()
    assert body['route'] == 'unrouted' and body['version'] == 1
    assert len(repo.get(sid)['messages']) == 2  # client + assistant


def test_intake_session_has_no_spec_until_generated():
    body = client.post('/sessions/intake', json={'studio': 'test-studio'}).json()
    assert body['state'] == 'intake' and body['spec'] is None
    assert client.get(f"/sessions/{body['id']}/spec").status_code == 409


# ---- state machine ------------------------------------------------------
def test_illegal_transition():
    with pytest.raises(TransitionError):
        move(State.SUBMITTED, State.EDITING)


def test_withdrawal_allowed_before_review_only():
    assert move(State.SUBMITTED, State.WITHDRAWN) == State.WITHDRAWN
    with pytest.raises(TransitionError):
        move(State.IN_REVIEW, State.WITHDRAWN)


def test_happy_path_and_reopen():
    path = [State.INTAKE, State.CLARIFYING, State.GENERATING, State.EDITING, State.READY,
            State.SUBMITTED, State.IN_REVIEW, State.CHANGES, State.EDITING]
    for current, target in zip(path, path[1:]):
        assert move(current, target) == target
    assert move(State.DECLINED, State.EDITING) == State.EDITING


def test_locked_states_are_not_editable():
    assert all(not can_edit(s) for s in LOCKED)
    assert can_edit(State.EDITING)
