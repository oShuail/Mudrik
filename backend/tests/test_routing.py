"""Walking-skeleton routing of unselected edit messages through the change classifier (4.4).
The classifier is replaced by a stub here so the tests do not depend on local model weights."""
import pytest
from fastapi.testclient import TestClient

from backend.main import app

client = TestClient(app)


def send(monkeypatch, prediction, text='ابي اضيف تتبع الطلب'):
    def fake(_text):
        if isinstance(prediction, Exception):
            raise prediction
        return prediction
    monkeypatch.setattr('backend.orchestrator.predict_change', fake)
    class ChangeDraft:
        def extract(self, messages, schema):
            return {'edits': [{'op': 'add_feature', 'target': 'reorder'}]}
    monkeypatch.setattr('backend.main.llm_factory', ChangeDraft)
    sid = client.post('/sessions').json()['id']
    return client.post(f'/sessions/{sid}/messages', json={'text': text}).json()


@pytest.mark.parametrize('label, route', [
    ('cosmetic', 'select_component'), ('content', 'select_component'), ('structural', 'impact_pending'),
    ('feature', 'impact_pending'), ('vague', 'diagnosis'), ('question', 'answer'),
])
def test_label_routes_without_changing_spec(monkeypatch, label, route):
    body = send(monkeypatch, {'label': label, 'confidence': 0.9, 'model_version': 'test', 'ask_question': False})
    assert body['route'] == route
    assert body['version'] == 1  # nothing is applied on this path
    assert '[' not in body['reply']                  # no debug text for the client; the label is kept with the message
    said = client.get(f"/sessions/{body['id']}/messages").json()['messages']
    assert said[-1]['route'] == route and said[-2] == {**said[-2], 'role': 'client', 'text': 'ابي اضيف تتبع الطلب'}


def test_low_confidence_asks_one_question(monkeypatch):
    body = send(monkeypatch, {'label': 'feature', 'confidence': 0.3, 'model_version': 'test', 'ask_question': True})
    assert body['route'] == 'clarify' and body['version'] == 1


def test_missing_model_is_explicit(monkeypatch):
    body = send(monkeypatch, FileNotFoundError('No change classifier in models/change_clf'))
    assert body['route'] == 'unrouted' and 'اختر العنصر' in body['reply']     # Arabic message, Arabic answer
