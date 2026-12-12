"""Запрос к модели с проверкой ответа кодом и повтором, если проверка не прошла.

Тот же приём, что у стилиста (app/services/stylist.py): ошибки проверки отправляются
модели по-русски, и она исправляет ответ. Повторов не больше MAX_RETRIES.
"""

from collections.abc import Callable

from pydantic import BaseModel

from app.ai.client import LLMClient, Message, Usage
from app.ai.errors import AIInvalidResponseError, AIQuotaExceededError, AIUnavailableError

MAX_RETRIES = 2  # повторных запросов после первого
# Сбои ИИ, после которых функции страницы образа отвечают запасным вариантом без ИИ.
AI_ERRORS = (AIUnavailableError, AIQuotaExceededError, AIInvalidResponseError)


async def ask_with_feedback[T: BaseModel](
    llm: LLMClient,
    system: str,
    prompt: str,
    schema: type[T],
    validate: Callable[[T], list[str]],
) -> tuple[T, Usage, int]:
    """Возвращает проверенный ответ, суммарный расход токенов и число попыток."""
    messages = [Message(role="user", text=prompt)]
    total = Usage(input_tokens=0, output_tokens=0)
    for attempt in range(1, MAX_RETRIES + 2):
        answer, raw, usage = await llm.generate_json(system, messages, schema)
        total = Usage(
            total.input_tokens + usage.input_tokens, total.output_tokens + usage.output_tokens
        )
        errors = validate(answer)
        if not errors:
            return answer, total, attempt
        feedback = (
            "Ответ не прошёл проверку:\n- "
            + "\n- ".join(errors)
            + "\nИсправь и пришли JSON заново."
        )
        messages += [Message(role="assistant", text=raw), Message(role="user", text=feedback)]
    raise AIInvalidResponseError("ИИ не смог дать корректный ответ. Попробуйте ещё раз.")
