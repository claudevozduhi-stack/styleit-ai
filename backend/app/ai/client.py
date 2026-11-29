"""Общий интерфейс языковой модели, с которым работает стилист.

Остальной код зависит от протокола LLMClient, а не от SDK Anthropic напрямую.
Это позволяет в тестах подменить модель заранее заданными ответами и не ходить в сеть.
Рабочая реализация — ClaudeClient в app/ai/claude_client.py.
"""

from dataclasses import dataclass
from typing import Literal, Protocol

from pydantic import BaseModel


@dataclass(frozen=True)
class Message:
    """Одна реплика диалога с моделью."""

    role: Literal["user", "assistant"]
    text: str


@dataclass(frozen=True)
class Usage:
    """Расход токенов на один запрос — для обезличенной статистики."""

    input_tokens: int
    output_tokens: int


class LLMClient(Protocol):
    """Минимальный интерфейс языковой модели, который нужен стилисту."""

    async def generate_json[T: BaseModel](
        self, system: str, messages: list[Message], schema: type[T]
    ) -> tuple[T, str, Usage]:
        """Возвращает разобранный объект, исходный JSON-текст ответа и расход токенов."""
        ...
