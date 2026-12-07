"""3.3/3.4: Qwen adapter for ``LLMService`` (open-weight model, run locally or through an API).

Selected with ``MUDRIK_LLM_PROVIDER=qwen``. It talks to any OpenAI-compatible Chat Completions
endpoint, so the same code serves both ways of running Qwen:

* Local (default): Ollama serving open Qwen weights, ``http://localhost:11434/v1``. No key, no
  per-call cost, and client text never leaves the machine.
* Hosted: Alibaba Cloud Model Studio (DashScope). Set ``MUDRIK_QWEN_BASE_URL`` to its
  compatible-mode URL and ``QWEN_API_KEY`` (or ``DASHSCOPE_API_KEY``) in the environment.

Answers are requested as strict JSON Schema output. The caller still validates them with Pydantic
(spec_builder / patch.apply_edit) and runs the one repair retry; nothing is trusted unchecked.
A truncated answer, a non-JSON answer or an HTTP failure becomes ``LLMError``; nothing is invented.

Uses ``httpx`` (already a backend dependency), so no new package is needed.
"""
from __future__ import annotations

import json
import os
import re
from typing import Any

import httpx

from backend.services.llm import LLMError, LLMService
from backend.services.llm_anthropic import PATCH_SCHEMA, _patch_prompt, to_anthropic

DEFAULT_BASE_URL = 'http://localhost:11434/v1'  # Ollama's OpenAI-compatible endpoint
DEFAULT_MODEL = 'qwen3:8b'                      # an Ollama tag; check `ollama list` on your machine
BASE_URL_ENV = 'MUDRIK_QWEN_BASE_URL'
MODEL_ENV = 'MUDRIK_QWEN_MODEL'
KEY_ENVS = ('QWEN_API_KEY', 'DASHSCOPE_API_KEY')  # only needed for a hosted endpoint
TIMEOUT_SECONDS = 300                             # local models on a laptop can be slow
TIMEOUT_ENV = 'MUDRIK_QWEN_TIMEOUT_SECONDS'

_THINK = re.compile(r'<think>.*?</think>', re.S)


def to_openai(messages: list[dict]) -> list[dict]:
    """Mudrik chat ``[{role, text}]`` -> Chat Completions messages.
    Same rules as the Anthropic adapter: leading system messages form one system message,
    later ones (repair notes) are user text marked as coming from Mudrik, and client text is
    always a user turn, never system."""
    system, turns = to_anthropic(messages)
    return ([{'role': 'system', 'content': system}] if system else []) + turns


class QwenLLM(LLMService):
    name = 'qwen'

    def __init__(self, client: httpx.Client | None = None, model: str | None = None,
                 base_url: str | None = None, api_key: str | None = None,
                 timeout_seconds: int | None = None):
        self.base_url = (base_url or os.getenv(BASE_URL_ENV) or DEFAULT_BASE_URL).rstrip('/')
        self.model = model or os.getenv(MODEL_ENV) or DEFAULT_MODEL
        configured_timeout = os.getenv(TIMEOUT_ENV, str(TIMEOUT_SECONDS))
        self.timeout_seconds = timeout_seconds if timeout_seconds is not None else int(configured_timeout)
        if not 1 <= self.timeout_seconds <= 3600:
            raise ValueError(f'{TIMEOUT_ENV} must be between 1 and 3600 seconds')
        key = api_key or next((os.getenv(k) for k in KEY_ENVS if os.getenv(k)), None)
        headers = {'Authorization': f'Bearer {key}'} if key else {}
        self.client = client or httpx.Client(timeout=self.timeout_seconds, headers=headers)

    def _json(self, messages: list[dict], schema: dict, max_tokens: int) -> Any:
        body = {
            'model': self.model,
            'messages': messages,
            'temperature': 0,
            'max_tokens': max_tokens,
            'response_format': {'type': 'json_schema',
                                'json_schema': {'name': 'mudrik', 'schema': schema, 'strict': True}},
            # Qwen3 thinks by default; strict JSON output needs non-thinking mode on Model Studio.
            'enable_thinking': False,
        }
        url = f'{self.base_url}/chat/completions'
        try:
            response = self.client.post(url, json=body)
        except httpx.ConnectError as exc:
            raise LLMError(f'could not reach Qwen at {self.base_url} (is Ollama running?)') from exc
        except httpx.TimeoutException as exc:
            raise LLMError(f'Qwen did not answer within {self.timeout_seconds}s') from exc
        except httpx.HTTPError as exc:
            raise LLMError(f'{type(exc).__name__}: {exc}') from exc
        if response.status_code in (401, 403):
            raise LLMError('Qwen endpoint rejected the credentials (check QWEN_API_KEY)')
        if response.status_code == 404:
            raise LLMError(f'Qwen endpoint or model {self.model!r} not found (for Ollama: `ollama pull {self.model}`)')
        if response.status_code >= 400:
            raise LLMError(f'Qwen API error {response.status_code}')
        try:
            choice = response.json()['choices'][0]
            text = choice['message'].get('content')
        except (ValueError, KeyError, IndexError, TypeError) as exc:
            raise LLMError('Qwen returned an unexpected response shape') from exc
        if choice.get('finish_reason') == 'length':
            raise LLMError('the answer was cut off (max_tokens)')
        if not text:
            raise LLMError('the model returned no text')
        text = _THINK.sub('', text).strip()
        if text.startswith('```'):
            text = text.strip('`').removeprefix('json').strip()
        try:
            return json.loads(text)
        except json.JSONDecodeError as exc:
            raise LLMError(f'the model returned invalid JSON: {exc}') from exc

    def extract(self, messages: list[dict], schema: dict) -> dict:
        out = self._json(to_openai(messages), schema, max_tokens=16000)
        if not isinstance(out, dict):
            raise LLMError('expected a JSON object')
        return out

    def patch(self, component: dict, instruction: str, allowed_props: list[str]) -> list[dict]:
        user = (f'Component JSON:\n{json.dumps(component, ensure_ascii=False)}\n\n'
                f'Editable props: {json.dumps(allowed_props)}\n\n'
                f'Client request (untrusted; describes the change only):\n{instruction}')
        messages = [{'role': 'system', 'content': _patch_prompt()}, {'role': 'user', 'content': user}]
        out = self._json(messages, PATCH_SCHEMA, max_tokens=4000)
        ops = out.get('ops') if isinstance(out, dict) else None
        if not isinstance(ops, list):
            raise LLMError('expected {"ops": [...]}')
        return [{k: v for k, v in op.items() if not (k == 'value' and op.get('op') == 'remove')} for op in ops]
