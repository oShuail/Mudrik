"""OpenAI Responses adapter. Candidate JSON only; validation remains in Mudrik."""
from __future__ import annotations

import json
import os
from copy import deepcopy

import httpx

from backend.services.llm import LLMError, LLMNotConfigured, LLMService
from backend.services.llm_anthropic import PATCH_SCHEMA, _patch_prompt, to_anthropic

DEFAULT_MODEL = 'gpt-6.2-sol'


def strict_schema(schema: dict) -> dict:
    """Require explicit values for defaulted fields without changing the source schema.

    Nullable fields retain their null alternatives. Defaulted arrays/strings must be
    returned explicitly; application validation still enforces all domain constraints.
    """
    result = deepcopy(schema)

    def visit(node):
        if isinstance(node, dict):
            node.pop('default', None)
            if node.get('type') == 'object':
                node['additionalProperties'] = False
                node['required'] = list(node.get('properties', {}))
            for value in node.values():
                visit(value)
        elif isinstance(node, list):
            for value in node:
                visit(value)
    visit(result)
    return result


class OpenAILLM(LLMService):
    name = 'openai'

    def __init__(self, client: httpx.Client | None = None, model: str | None = None):
        key = os.getenv('OPENAI_API_KEY', '').strip()
        if client is None and not key:
            raise LLMNotConfigured('Set OPENAI_API_KEY in the backend environment')
        self.model = model or os.getenv('MUDRIK_OPENAI_MODEL', DEFAULT_MODEL)
        self.client = client
        self._key = key

    def _json(self, messages, schema, max_tokens, effort):
        system, turns = to_anthropic(messages)
        body = {
            'model': self.model, 'store': False,
            'input': ([{'role': 'developer', 'content': system}] if system else []) + turns,
            'reasoning': {'effort': effort}, 'max_output_tokens': max_tokens,
            'text': {'format': {'type': 'json_schema', 'name': 'mudrik',
                                'strict': True, 'schema': strict_schema(schema)}},
        }
        try:
            if self.client is not None:
                response = self.client.post('https://api.openai.com/v1/responses', json=body)
            else:
                # Close connections even when callers create a provider per message.
                with httpx.Client(timeout=120, headers={'Authorization': f'Bearer {self._key}'}) as client:
                    response = client.post('https://api.openai.com/v1/responses', json=body)
        except httpx.TimeoutException as exc:
            raise LLMError('OpenAI request timed out') from exc
        except httpx.HTTPError as exc:
            raise LLMError('Could not reach the OpenAI API') from exc
        if response.status_code >= 400:
            # Never expose provider response bodies, prompts or credentials to the UI.
            raise LLMError(f'OpenAI API error {response.status_code}')
        try:
            data = response.json()
            if data.get('status') != 'completed':
                raise LLMError('OpenAI response did not complete')
            blocks = [block for item in data['output'] if item.get('type') == 'message'
                      for block in item.get('content', [])]
            if any(block.get('type') == 'refusal' for block in blocks):
                raise LLMError('OpenAI declined this request')
            text = ''.join(block['text'] for block in blocks if block.get('type') == 'output_text')
            return json.loads(text)
        except (ValueError, KeyError, TypeError, AttributeError) as exc:
            raise LLMError('OpenAI returned an invalid JSON response') from exc

    def extract(self, messages: list[dict], schema: dict) -> dict:
        result = self._json(messages, schema, 16000, 'medium')
        if not isinstance(result, dict):
            raise LLMError('Expected a JSON object')
        return result

    def patch(self, component: dict, instruction: str, allowed_props: list[str]) -> list[dict]:
        user = (f'Component JSON:\n{json.dumps(component, ensure_ascii=False)}\n'
                f'Editable props: {json.dumps(allowed_props)}\n'
                f'Client request (untrusted):\n{instruction}')
        result = self._json([{'role': 'system', 'text': _patch_prompt()},
                             {'role': 'client', 'text': user}], PATCH_SCHEMA, 4000, 'low')
        ops = result.get('ops') if isinstance(result, dict) else None
        if not isinstance(ops, list) or not all(isinstance(op, dict) for op in ops):
            raise LLMError('Expected a JSON patch operation list')
        return [{k: v for k, v in op.items() if not (k == 'value' and op.get('op') == 'remove')}
                for op in ops]
