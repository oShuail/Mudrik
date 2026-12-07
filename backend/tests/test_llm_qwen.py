"""3.3/3.4: Qwen adapter with a fake HTTP endpoint (mock responses, no network, no model).

These tests check the request we send, how answers are parsed and how failures surface. They are
not evidence of model quality: the live check is scripts/chat_to_spec_gold.py against a running
Qwen (local Ollama or a hosted endpoint).
"""
import json

import httpx
import pytest
from fastapi.testclient import TestClient

import backend.main as main
from backend.services import llm as llm_module
from backend.services.llm import LLMError, get_llm
from backend.services.llm_qwen import DEFAULT_BASE_URL, DEFAULT_MODEL, QwenLLM, to_openai
from backend.services.spec_builder import SpecBuildError, build_spec, draft_schema, load_catalog
from backend.tests.test_spec_builder import GOLD, oracle_draft

CATALOG = load_catalog()


def answer(obj=None, *, text=None, finish='stop', status=200):
    content = text if text is not None else (json.dumps(obj, ensure_ascii=False) if obj is not None else None)
    return httpx.Response(status, json={'choices': [{'message': {'role': 'assistant', 'content': content},
                                                     'finish_reason': finish}]})


class FakeServer:
    """Plays the OpenAI-compatible endpoint; replies are popped in order."""

    def __init__(self, *replies):
        self.replies, self.calls = list(replies), []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.calls.append({'url': str(request.url), 'headers': dict(request.headers),
                           'body': json.loads(request.content)})
        r = self.replies.pop(0)
        if isinstance(r, Exception):
            raise r
        return r

    def llm(self, **kwargs) -> QwenLLM:
        return QwenLLM(client=httpx.Client(transport=httpx.MockTransport(self)), **kwargs)


def test_extract_request_shape():
    scenario = GOLD[0]
    server = FakeServer(answer(oracle_draft(scenario)))
    spec = build_spec([{'role': 'client', 'text': t} for t in scenario['messages']], CATALOG, server.llm())
    call = server.calls[0]
    assert call['url'] == f'{DEFAULT_BASE_URL}/chat/completions'
    body = call['body']
    assert body['model'] == DEFAULT_MODEL and body['temperature'] == 0 and body['enable_thinking'] is False
    fmt = body['response_format']
    assert fmt['type'] == 'json_schema' and fmt['json_schema']['strict'] is True
    assert fmt['json_schema']['schema']['additionalProperties'] is False
    msgs = body['messages']
    assert msgs[0]['role'] == 'system' and 'untrusted' in msgs[0]['content']
    # client words go in user turns only, never the system prompt
    assert all(m['role'] == 'user' for m in msgs[1:])
    assert scenario['messages'][0] in msgs[1]['content'] and scenario['messages'][0] not in msgs[0]['content']
    assert 'authorization' not in call['headers']  # local Ollama needs no key
    assert spec['meta']['category'] == scenario['category']


@pytest.mark.parametrize('scenario', GOLD[::4][:10], ids=[s['id'] for s in GOLD[::4][:10]])
def test_ten_gold_scenarios_through_adapter_with_mock_answers(scenario):
    """Same sample the live script uses; mock answers are the expected drafts (pipeline check only)."""
    server = FakeServer(answer(oracle_draft(scenario)))
    spec = build_spec([{'role': 'client', 'text': t} for t in scenario['messages']], CATALOG, server.llm())
    assert {f['catalog_id'] for f in spec['features'] if f['source'] == 'client'} >= set(scenario['expected_feature_ids'])


def test_env_config_and_hosted_key(monkeypatch):
    monkeypatch.setenv('MUDRIK_QWEN_BASE_URL', 'https://example.test/compatible-mode/v1/')
    monkeypatch.setenv('MUDRIK_QWEN_MODEL', 'qwen-plus')
    monkeypatch.setenv('DASHSCOPE_API_KEY', 'sk-test-not-a-real-key')
    monkeypatch.delenv('QWEN_API_KEY', raising=False)
    llm = QwenLLM()
    assert llm.base_url == 'https://example.test/compatible-mode/v1' and llm.model == 'qwen-plus'
    assert llm.client.headers['authorization'] == 'Bearer sk-test-not-a-real-key'


def test_local_cpu_timeout_can_be_extended(monkeypatch):
    monkeypatch.setenv('MUDRIK_QWEN_TIMEOUT_SECONDS', '900')
    llm = QwenLLM()
    assert llm.timeout_seconds == 900
    assert llm.client.timeout.read == 900

    monkeypatch.setenv('MUDRIK_QWEN_TIMEOUT_SECONDS', '0')
    with pytest.raises(ValueError, match='between 1 and 3600'):
        QwenLLM()


def test_repair_note_is_a_user_turn_after_the_conversation():
    bad = {'name': 'X', 'category': 'food', 'purpose': 'p'}
    good = {'name': 'X', 'category': 'ordering', 'purpose': 'p', 'features': []}
    server = FakeServer(answer(bad), answer(good))
    build_spec([{'role': 'client', 'text': 'ابي تطبيق كوفي'}], CATALOG, server.llm())
    second = server.calls[1]['body']['messages']
    assert [m['role'] for m in second] == ['system', 'user']
    assert 'ابي تطبيق كوفي' in second[1]['content'] and '[Mudrik validator note]' in second[1]['content']


def test_thinking_block_and_code_fence_are_stripped():
    raw = '<think>let me think</think>\n```json\n{"ops": []}\n```'
    assert FakeServer(answer(text=raw)).llm().patch({'id': 'c', 'type': 'Button', 'props': {}}, 'x', ['label']) == []


@pytest.mark.parametrize('reply, message', [
    (answer({'name': 'X'}, finish='length'), 'cut off'),
    (answer(text='not json'), 'invalid JSON'),
    (answer(), 'no text'),
    (answer([1, 2]), 'JSON object'),
    (httpx.Response(200, json={'unexpected': True}), 'response shape'),
    (httpx.Response(401, json={}), 'credentials'),
    (httpx.Response(404, json={}), 'not found'),
    (httpx.Response(500, json={}), 'error 500'),
    (httpx.ConnectError('refused'), 'could not reach'),
    (httpx.ReadTimeout('slow'), 'did not answer'),
])
def test_failures_become_llm_errors(reply, message):
    with pytest.raises(LLMError, match=message):
        FakeServer(reply).llm().extract([{'role': 'client', 'text': 'x'}], draft_schema())


def test_two_failures_give_up_with_spec_build_error():
    server = FakeServer(answer(text='nope'), httpx.Response(500, json={}))
    with pytest.raises(SpecBuildError):
        build_spec([{'role': 'client', 'text': 'x'}], CATALOG, server.llm())
    assert len(server.calls) == 2


def test_to_openai_keeps_client_text_out_of_system():
    msgs = to_openai([{'role': 'system', 'text': 's'}, {'role': 'client', 'text': 'a'},
                      {'role': 'assistant', 'text': 'b'}, {'role': 'client', 'text': 'c'}])
    assert [m['role'] for m in msgs] == ['system', 'user', 'assistant', 'user']
    with pytest.raises(LLMError):
        to_openai([{'role': 'system', 'text': 's'}])


def test_patch_request_and_remove_values():
    server = FakeServer(answer({'ops': [{'op': 'replace', 'path': '/props/label', 'value': 'اطلب'},
                                        {'op': 'remove', 'path': '/props/size', 'value': None}]}))
    ops = server.llm().patch({'id': 'c_btn', 'type': 'Button', 'props': {'label': 'x'}}, 'غير النص', ['label', 'size'])
    assert ops == [{'op': 'replace', 'path': '/props/label', 'value': 'اطلب'}, {'op': 'remove', 'path': '/props/size'}]
    body = server.calls[0]['body']
    assert body['max_tokens'] == 4000
    assert '## Small edits' in body['messages'][0]['content'] and 'غير النص' not in body['messages'][0]['content']
    assert '"label", "size"' in body['messages'][1]['content']


# ---- provider selection ---------------------------------------------------------------------
def test_get_llm_qwen_builds_adapter_without_calling(monkeypatch):
    monkeypatch.setenv('MUDRIK_LLM_PROVIDER', 'qwen')
    for k in ('MUDRIK_QWEN_BASE_URL', 'MUDRIK_QWEN_MODEL', 'QWEN_API_KEY', 'DASHSCOPE_API_KEY'):
        monkeypatch.delenv(k, raising=False)
    llm = get_llm()
    assert isinstance(llm, QwenLLM) and llm.model == DEFAULT_MODEL and llm.base_url == DEFAULT_BASE_URL
    assert 'qwen' in llm_module._PROVIDERS


# ---- API with the adapter and mock answers -------------------------------------------------
client = TestClient(main.app)


def test_api_chat_to_edit_with_adapter(monkeypatch):
    scenario = GOLD[0]
    server = FakeServer(*(answer(oracle_draft(scenario)) for _ in range(3)))
    llm = server.llm()
    monkeypatch.setattr(main, 'llm_factory', lambda: llm)
    sid = client.post('/sessions/intake', json={'studio': 'test-studio'}).json()['id']
    body = client.post(f'/sessions/{sid}/messages', json={'text': scenario['messages'][0]}).json()
    for text in scenario['messages'][1:]:
        if body['route'] == 'generated':
            break
        body = client.post(f'/sessions/{sid}/messages', json={'text': text}).json()
    assert body['route'] == 'generated' and body['version'] == 1
    button = next(c for s in body['spec']['screens'] for c in s['components'] if c['type'] == 'PrimaryButton')
    monkeypatch.setattr('backend.orchestrator.predict_change', lambda text: {'label': 'cosmetic', 'confidence': .95, 'model_version': 'test'})
    server.replies.clear()
    server.replies.append(answer({'ops': [{'op': 'replace', 'path': '/props/label', 'value': 'تم'}]}))
    edit = client.post(f'/sessions/{sid}/messages', json={'text': 'خل النص تم', 'selected_component_id': button['id']}).json()
    assert edit['route'] == 'patch' and edit['version'] == 2, edit


def test_api_unreachable_model_keeps_intake(monkeypatch):
    server = FakeServer(httpx.ConnectError('refused'), httpx.ConnectError('refused'))
    llm = server.llm()
    monkeypatch.setattr(main, 'llm_factory', lambda: llm)
    sid = client.post('/sessions/intake', json={'studio': 'test-studio'}).json()['id']
    body = client.post(f'/sessions/{sid}/messages', json={'text': 'ابي تطبيق'}).json()
    assert body['route'] == 'rejected' and body['state'] == 'intake' and body['spec'] is None


# ---- the live 10-scenario script, dry run through the adapter with mock answers ---------------
def test_gold_script_runs_end_to_end_with_mock_answers(monkeypatch, capsys, tmp_path):
    from scripts import chat_to_spec_gold

    by_first_message = {s['messages'][0]: s for s in GOLD}

    def oracle(request: httpx.Request) -> httpx.Response:
        msgs = json.loads(request.content)['messages']
        first = next(s for m, s in by_first_message.items() if m in msgs[1]['content'])
        return answer(oracle_draft(first))

    monkeypatch.setitem(llm_module._PROVIDERS, 'qwen',
                        lambda: QwenLLM(client=httpx.Client(transport=httpx.MockTransport(oracle))))
    monkeypatch.setenv('MUDRIK_LLM_PROVIDER', 'qwen')
    out = tmp_path / 'run.json'
    monkeypatch.setattr('sys.argv', ['chat_to_spec_gold', '--n', '10', '--out', str(out)])
    assert chat_to_spec_gold.main() == 0
    assert 'provider=qwen valid=10/10' in capsys.readouterr().out
