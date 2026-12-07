"""3.3/3.4. Provider-neutral LLM interface.

``get_llm()`` raises ``LLMNotConfigured`` unless a provider is selected with ``MUDRIK_LLM_PROVIDER``
and its credentials are present; callers must surface that explicitly, never fall back to invented
output. Shipped adapters: ``openai`` (backend/services/llm_openai.py), ``anthropic`` (backend/services/llm_anthropic.py, key from the environment)
and ``qwen`` (backend/services/llm_qwen.py, local Ollama by default or any OpenAI-compatible endpoint).
Another adapter: subclass ``LLMService``, read its key from the environment (never from Git), then
``register_provider('<name>', factory)``.

The LLM only returns candidate JSON. It never changes session state, prices, feasibility or routes.
"""
from __future__ import annotations

import os
from abc import ABC, abstractmethod
from typing import Callable

PROVIDER_ENV = 'MUDRIK_LLM_PROVIDER'


class LLMNotConfigured(RuntimeError):
    """No provider selected/registered. The API answers with route='not_configured'."""


class LLMError(RuntimeError):
    """The provider failed or returned something that is not JSON."""


class LLMService(ABC):
    name: str = 'abstract'

    @abstractmethod
    def extract(self, messages: list[dict], schema: dict) -> dict:
        """Return one JSON object conforming to ``schema`` from the chat ``messages``
        (``[{role, text}]``). Structured JSON only; no state mutation."""

    @abstractmethod
    def patch(self, component: dict, instruction: str, allowed_props: list[str]) -> list[dict]:
        """Return an RFC 6902 patch with paths relative to the component (``/props/<key>``)."""


_PROVIDERS: dict[str, Callable[[], LLMService]] = {}


def register_provider(name: str, factory: Callable[[], LLMService]) -> None:
    _PROVIDERS[name] = factory


def get_llm() -> LLMService:
    name = os.getenv(PROVIDER_ENV, '').strip()
    if not name:
        raise LLMNotConfigured(f'No LLM provider configured (set {PROVIDER_ENV}, e.g. anthropic)')
    if name not in _PROVIDERS:
        raise LLMNotConfigured(f'LLM provider {name!r} has no adapter in this build')
    return _PROVIDERS[name]()


def _anthropic() -> LLMService:
    from backend.services.llm_anthropic import AnthropicLLM  # imported lazily: SDK optional at startup
    return AnthropicLLM()


register_provider('anthropic', _anthropic)


def _qwen() -> LLMService:
    from backend.services.llm_qwen import QwenLLM
    return QwenLLM()


register_provider('qwen', _qwen)


def _openai() -> LLMService:
    from backend.services.llm_openai import OpenAILLM
    return OpenAILLM()


register_provider('openai', _openai)
