"""Protocol and pipeline tests with mock responses; not live model quality evidence."""
import json

import httpx
import pytest

from backend.services.llm import LLMError, LLMNotConfigured, get_llm
from backend.services.llm_openai import OpenAILLM, strict_schema
from backend.services.spec_builder import build_spec, draft_schema, load_catalog
from backend.tests.test_spec_builder import GOLD, oracle_draft


def response(value):
    return {'status': 'completed', 'output': [{'type': 'message', 'content': [
        {'type': 'output_text', 'text': json.dumps(value, ensure_ascii=False)}]}]}


def provider(payload, calls=None, status=200):
    def serve(request):
        if calls is not None:
            calls.append(json.loads(request.content))
        return httpx.Response(status, json=payload)
    return OpenAILLM(client=httpx.Client(transport=httpx.MockTransport(serve)))


@pytest.mark.parametrize('scenario', GOLD[::4][:10], ids=lambda s: s['id'])
def test_pipeline_with_mock_drafts(scenario):
    calls = []
    llm = provider(response(oracle_draft(scenario)), calls)
    spec = build_spec([{'role': 'client', 'text': t} for t in scenario['messages']], load_catalog(), llm)
    assert spec['meta']['category'] == scenario['category']
    assert calls[0]['store'] is False
    assert calls[0]['input'][0]['role'] == 'developer'
    assert all(t['role'] == 'user' for t in calls[0]['input'][1:])
    assert 'enable_thinking' not in calls[0]
    assert 'temperature' not in calls[0]


def test_strict_schema_preserves_source_and_nullable_constraints():
    source = draft_schema()
    before = json.dumps(source)
    result = strict_schema(source)
    assert json.dumps(source) == before
    assert set(result['required']) == set(result['properties'])
    assert {'type': 'null'} in result['properties']['budget_sar_min']['anyOf']
    feature = result['$defs']['DraftFeature']
    assert set(feature['required']) == set(feature['properties'])
    assert feature['properties']['phrase']['minLength'] == 1


@pytest.mark.parametrize('payload', [
    {'status': 'incomplete', 'output': []},
    {'status': 'completed', 'output': [{'type': 'message', 'content': [{'type': 'refusal'}]}]},
    {'status': 'completed', 'output': []},
    {'status': 'completed', 'output': None},
    response([]),
])
def test_bad_responses_fail_explicitly(payload):
    with pytest.raises(LLMError):
        provider(payload).extract([{'role': 'client', 'text': 'hello'}], draft_schema())


@pytest.mark.parametrize('status', [401, 403, 429, 500])
def test_http_errors_do_not_expose_body(status):
    with pytest.raises(LLMError, match=f'OpenAI API error {status}') as exc:
        provider({'secret': 'do-not-expose'}, status=status).extract(
            [{'role': 'client', 'text': 'hello'}], draft_schema())
    assert 'do-not-expose' not in str(exc.value)


def test_remove_patch_and_untrusted_instruction():
    calls = []
    llm = provider(response({'ops': [{'op': 'remove', 'path': '/props/label', 'value': None}]}), calls)
    assert llm.patch({'id': 'c1'}, 'remove label', ['label']) == [{'op': 'remove', 'path': '/props/label'}]
    assert 'remove label' in calls[0]['input'][-1]['content']
    assert 'remove label' not in calls[0]['input'][0]['content']


def test_missing_key_and_registration(monkeypatch):
    monkeypatch.setenv('MUDRIK_LLM_PROVIDER', 'openai')
    monkeypatch.delenv('OPENAI_API_KEY', raising=False)
    with pytest.raises(LLMNotConfigured):
        get_llm()
    monkeypatch.setenv('OPENAI_API_KEY', 'test-only')
    assert get_llm().name == 'openai'
