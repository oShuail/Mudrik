"""3.3/3.4: Anthropic adapter with a fake client (mock responses, no network, no key).

These tests check the request we send, how answers are parsed and how failures surface. They are
not evidence of model quality: the live check is scripts/chat_to_spec_gold.py with a real key.
"""
import json
from types import SimpleNamespace

import anthropic
import httpx2
import pytest
from fastapi.testclient import TestClient

import backend.main as main
from backend.services import llm as llm_module
from backend.services.llm import LLMError, LLMNotConfigured, get_llm
from backend.services.llm_anthropic import DEFAULT_MODEL, FALLBACK_BETA, AnthropicLLM, to_anthropic
from backend.services.spec_builder import SpecBuildError, build_spec, draft_schema, load_catalog
from backend.tests.test_spec_builder import GOLD, oracle_draft

CATALOG = load_catalog()


def answer(obj=None, *, text=None, stop_reason='end_turn'):
    blocks = [SimpleNamespace(type='thinking', thinking='')]
    if text is not None or obj is not None:
        blocks.append(SimpleNamespace(type='text', text=text if text is not None else json.dumps(obj, ensure_ascii=False)))
    return SimpleNamespace(stop_reason=stop_reason, content=blocks)


class FakeMessages:
    def __init__(self, replies):
        self.replies, self.calls = list(replies), []

    def create(self, **kwargs):
        self.calls.append(kwargs)
        r = self.replies.pop(0)
        if isinstance(r, Exception):
            raise r
        return r


class FakeClient:
    def __init__(self, *replies):
        self.messages = FakeMessages(replies)
        self.beta = SimpleNamespace(messages=self.messages)


def test_model_id_is_known_to_the_sdk():
    from anthropic.types.model_param import ModelParam
    assert DEFAULT_MODEL in str(ModelParam)


def test_extract_request_shape():
    scenario = GOLD[0]
    fake = FakeClient(answer(oracle_draft(scenario)))
    spec = build_spec([{'role': 'client', 'text': t} for t in scenario['messages']], CATALOG, AnthropicLLM(fake))
    call = fake.messages.calls[0]
    assert call['model'] == 'claude-opus-5-5'
    assert call['betas'] == [FALLBACK_BETA] and call['fallbacks'] == 'default'
    assert 'thinking' not in call  # Opus 5.5 always thinks; effort is the control
    assert call['output_config']['effort'] == 'medium'
    fmt = call['output_config']['format']
    assert fmt['type'] == 'json_schema' and fmt['schema']['additionalProperties'] is False
    assert '"minLength"' not in json.dumps(fmt['schema'])  # moved into descriptions by the SDK
    assert 'untrusted' in call['system'] and '- menu_catalog (ordering)' in call['system']
    # client words go in user turns only, never the system prompt
    assert all(m['role'] == 'user' for m in call['messages'])
    assert scenario['messages'][0] in call['messages'][0]['content']
    assert scenario['messages'][0] not in call['system']
    assert spec['meta']['category'] == scenario['category']


@pytest.mark.parametrize('scenario', GOLD[::4][:10], ids=[s['id'] for s in GOLD[::4][:10]])
def test_ten_gold_scenarios_through_adapter_with_mock_answers(scenario):
    """Same sample the live script uses; mock answers are the expected drafts (pipeline check only)."""
    fake = FakeClient(answer(oracle_draft(scenario)))
    spec = build_spec([{'role': 'client', 'text': t} for t in scenario['messages']], CATALOG, AnthropicLLM(fake))
    assert {f['catalog_id'] for f in spec['features'] if f['source'] == 'client'} >= set(scenario['expected_feature_ids'])


def test_repair_note_is_a_user_turn_after_the_conversation():
    bad = {'name': 'X', 'category': 'food', 'purpose': 'p'}
    good = {'name': 'X', 'category': 'ordering', 'purpose': 'p', 'features': []}
    fake = FakeClient(answer(bad), answer(good))
    build_spec([{'role': 'client', 'text': 'ابي تطبيق كوفي'}], CATALOG, AnthropicLLM(fake))
    second = fake.messages.calls[1]['messages']
    assert len(second) == 1 and second[0]['role'] == 'user'
    assert 'ابي تطبيق كوفي' in second[0]['content'] and '[Mudrik validator note]' in second[0]['content']


@pytest.mark.parametrize('reply, message', [
    (answer(stop_reason='refusal'), 'declined'),
    (answer({'name': 'X'}, stop_reason='max_tokens'), 'cut off'),
    (answer(text='not json'), 'invalid JSON'),
    (answer(), 'no text'),
    (answer([1, 2]), 'JSON object'),
])
def test_bad_answers_become_llm_errors(reply, message):
    with pytest.raises(LLMError, match=message):
        AnthropicLLM(FakeClient(reply)).extract([{'role': 'client', 'text': 'x'}], draft_schema())


def _status(cls, code):
    request = httpx2.Request('POST', 'https://api.anthropic.com/v1/messages')
    return cls('boom', response=httpx2.Response(code, request=request), body=None)


@pytest.mark.parametrize('exc, message', [
    (_status(anthropic.RateLimitError, 429), 'error 429'),
    (_status(anthropic.AuthenticationError, 401), 'credentials'),
    (anthropic.APIConnectionError(request=httpx2.Request('POST', 'https://api.anthropic.com')), 'could not reach'),
])
def test_api_errors_become_llm_errors(exc, message):
    with pytest.raises(LLMError, match=message):
        AnthropicLLM(FakeClient(exc)).extract([{'role': 'client', 'text': 'x'}], draft_schema())


def test_two_failures_give_up_with_spec_build_error():
    fake = FakeClient(answer(stop_reason='refusal'), _status(anthropic.InternalServerError, 500))
    with pytest.raises(SpecBuildError):
        build_spec([{'role': 'client', 'text': 'x'}], CATALOG, AnthropicLLM(fake))
    assert len(fake.messages.calls) == 2


def test_fallbacks_can_be_turned_off(monkeypatch):
    fake = FakeClient(answer({'ops': []}))
    fake.beta = None  # must not be used
    AnthropicLLM(fake, fallbacks=False).patch({'id': 'c', 'type': 'Button', 'props': {}}, 'x', ['label'])
    assert 'betas' not in fake.messages.calls[0]


def test_to_anthropic_requires_a_client_message_last():
    with pytest.raises(LLMError):
        to_anthropic([{'role': 'system', 'text': 's'}])
    system, turns = to_anthropic([{'role': 'system', 'text': 's'}, {'role': 'client', 'text': 'a'},
                                  {'role': 'assistant', 'text': 'b'}, {'role': 'client', 'text': 'c'}])
    assert system == 's' and [t['role'] for t in turns] == ['user', 'assistant', 'user']


def test_patch_request_and_remove_values():
    fake = FakeClient(answer({'ops': [{'op': 'replace', 'path': '/props/label', 'value': 'اطلب'},
                                      {'op': 'remove', 'path': '/props/size', 'value': None}]}))
    ops = AnthropicLLM(fake).patch({'id': 'c_btn', 'type': 'Button', 'props': {'label': 'x'}}, 'غير النص', ['label', 'size'])
    assert ops == [{'op': 'replace', 'path': '/props/label', 'value': 'اطلب'}, {'op': 'remove', 'path': '/props/size'}]
    call = fake.messages.calls[0]
    assert call['output_config']['effort'] == 'low'
    assert '## Small edits' in call['system'] and 'غير النص' not in call['system']
    assert '"label", "size"' in call['messages'][0]['content']


# ---- provider selection ---------------------------------------------------------------------
def test_get_llm_anthropic_without_credentials_is_not_configured(monkeypatch):
    monkeypatch.setenv('MUDRIK_LLM_PROVIDER', 'anthropic')
    monkeypatch.delenv('ANTHROPIC_API_KEY', raising=False)
    monkeypatch.delenv('ANTHROPIC_AUTH_TOKEN', raising=False)
    monkeypatch.setattr(anthropic.Anthropic, '__init__', _no_credentials_init, raising=True)
    with pytest.raises(LLMNotConfigured, match='credentials'):
        get_llm()


_real_init = anthropic.Anthropic.__init__


def _no_credentials_init(self, **kwargs):
    # Ignore any local `ant auth login` profile so the test is the same on every machine.
    _real_init(self, api_key=None, **kwargs)
    self.api_key = self.auth_token = None
    self.credentials = None


def test_get_llm_anthropic_with_key_builds_adapter_without_calling(monkeypatch):
    monkeypatch.setenv('MUDRIK_LLM_PROVIDER', 'anthropic')
    monkeypatch.setenv('ANTHROPIC_API_KEY', 'sk-test-not-a-real-key')
    llm = get_llm()
    assert isinstance(llm, AnthropicLLM) and llm.model == DEFAULT_MODEL
    assert 'anthropic' in llm_module._PROVIDERS


# ---- API with the adapter and mock answers -------------------------------------------------
client = TestClient(main.app)


def test_api_chat_to_edit_with_adapter(monkeypatch):
    scenario = GOLD[0]
    fake = FakeClient(answer({**oracle_draft(scenario), 'users': ['customers']}))
    monkeypatch.setattr(main, 'llm_factory', lambda: AnthropicLLM(fake))
    sid = client.post('/sessions/intake', json={'studio': 'test-studio'}).json()['id']
    body = client.post(f'/sessions/{sid}/messages', json={'text': scenario['messages'][0]}).json()
    assert body['route'] == 'generated' and body['version'] == 1
    button = next(c for s in body['spec']['screens'] for c in s['components'] if c['type'] == 'PrimaryButton')
    fake.messages.replies.append(answer({'ops': [{'op': 'replace', 'path': '/props/label', 'value': 'تم'}]}))
    edit = client.post(f'/sessions/{sid}/messages', json={'text': 'خل النص تم', 'selected_component_id': button['id']}).json()
    assert edit['route'] == 'patch' and edit['version'] == 2
    edited = next(c for s in edit['spec']['screens'] for c in s['components'] if c['id'] == button['id'])
    assert edited['props']['label'] == 'تم'


def test_api_refusal_keeps_intake(monkeypatch):
    fake = FakeClient(answer(stop_reason='refusal'), answer(stop_reason='refusal'))
    monkeypatch.setattr(main, 'llm_factory', lambda: AnthropicLLM(fake))
    sid = client.post('/sessions/intake', json={'studio': 'test-studio'}).json()['id']
    body = client.post(f'/sessions/{sid}/messages', json={'text': 'ابي تطبيق'}).json()
    assert body['route'] == 'rejected' and body['state'] == 'intake' and body['spec'] is None


# ---- the live 10-scenario script, dry run through the adapter with mock answers ---------------
def test_gold_script_runs_end_to_end_with_mock_answers(monkeypatch, capsys, tmp_path):
    from scripts import chat_to_spec_gold

    by_first_message = {s['messages'][0]: s for s in GOLD}

    class OracleClient(FakeClient):
        def __init__(self):
            super().__init__()
            self.messages.create = self.create

        def create(self, **kwargs):
            self.messages.calls.append(kwargs)
            first = next(s for m, s in by_first_message.items() if m in kwargs['messages'][0]['content'])
            return answer(oracle_draft(first))

    monkeypatch.setitem(llm_module._PROVIDERS, 'anthropic', lambda: AnthropicLLM(OracleClient()))
    monkeypatch.setenv('MUDRIK_LLM_PROVIDER', 'anthropic')
    out = tmp_path / 'run.json'
    monkeypatch.setattr('sys.argv', ['chat_to_spec_gold', '--n', '10', '--out', str(out)])
    assert chat_to_spec_gold.main() == 0
    assert 'provider=anthropic valid=10/10' in capsys.readouterr().out
    assert len(json.loads(out.read_text(encoding='utf-8'))) == 10
