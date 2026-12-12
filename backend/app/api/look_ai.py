"""Эндпоинты ИИ-функций страницы образа: умная замена вещи и разбор образа.

Оба эндпоинта списывают одну бесплатную ИИ-операцию из отдельного суточного лимита,
чтобы не тратить лимит капсул. Если ИИ не ответил и показан запасной вариант по правилам,
операция возвращается.
"""

import time
from collections.abc import Awaitable, Callable
from typing import Annotated, Protocol

from fastapi import APIRouter, Depends, Header, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from app.ai.client import LLMClient, Usage
from app.api.stylist import get_llm, get_metrics
from app.core.db import get_session
from app.schemas.look_replace import ReplaceOut, ReplaceRequest
from app.schemas.look_review import LookReviewOut, ReviewRequest
from app.services.limits import DailyLimiter, DailyLimitExceededError, InvalidClientIdError
from app.services.look_context import LookItemNotFoundError, LookSizeError
from app.services.look_review import review_look
from app.services.metrics import AIMetrics
from app.services.replacement import NoReplacementError, replace_item

router = APIRouter(prefix="/looks", tags=["looks"])
REMAINING_HEADER = "X-Look-AI-Remaining"


class AiRun(Protocol):
    """Результат сценария с ИИ: нужен роутеру для лимита и статистики."""

    @property
    def usage(self) -> Usage:
        """Расход токенов на все попытки."""
        ...

    @property
    def attempts(self) -> int:
        """Сколько раз спрашивали модель."""
        ...

    @property
    def ai_error(self) -> str | None:
        """Текст сбоя ИИ, если ответ собран правилами без ИИ."""
        ...


def get_look_ai_limiter(request: Request) -> DailyLimiter:
    """Суточный лимит ИИ-замен и разборов образа."""
    limiter: DailyLimiter = request.app.state.look_ai_limiter
    return limiter


def consume(limiter: DailyLimiter, client_id: str | None) -> int:
    """Списывает одну операцию или отвечает понятной ошибкой 400/429."""
    try:
        return limiter.consume(client_id)
    except InvalidClientIdError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc
    except DailyLimitExceededError as exc:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            "Бесплатные ИИ-замены и разборы на сегодня закончились. Возвращайтесь завтра.",
        ) from exc


async def run_with_limits[R: AiRun](
    scenario: Callable[[], Awaitable[R]],
    limiter: DailyLimiter,
    metrics: AIMetrics,
    client_id: str | None,
    response: Response,
) -> R:
    """Общая обвязка: лимит, перевод ошибок в HTTP, возврат операции и статистика ИИ."""
    remaining = consume(limiter, client_id)
    started = time.perf_counter()
    try:
        result = await scenario()
    except LookItemNotFoundError as exc:
        limiter.refund(client_id)
        raise HTTPException(status.HTTP_404_NOT_FOUND, str(exc)) from exc
    except (LookSizeError, NoReplacementError) as exc:
        limiter.refund(client_id)
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(exc)) from exc
    elapsed_ms = (time.perf_counter() - started) * 1000
    ok = result.ai_error is None
    metrics.record(
        ok, elapsed_ms, result.attempts, result.usage.input_tokens, result.usage.output_tokens
    )
    if not ok:
        # ИИ не ответил: пользователь получил запасной вариант, операция не списывается.
        limiter.refund(client_id)
        remaining += 1
    response.headers[REMAINING_HEADER] = str(remaining)
    return result


@router.post("/replace", response_model=ReplaceOut, summary="Умная замена вещи в образе")
async def replace(
    body: ReplaceRequest,
    response: Response,
    session: Annotated[Session, Depends(get_session)],
    llm: Annotated[LLMClient, Depends(get_llm)],
    limiter: Annotated[DailyLimiter, Depends(get_look_ai_limiter)],
    metrics: Annotated[AIMetrics, Depends(get_metrics)],
    x_client_id: Annotated[str | None, Header()] = None,
) -> ReplaceOut:
    """Подбирает 1–3 замены вещи того же типа по меркам, пожеланию, стилю и бюджету.

    У каждой замены — цена образа и смета капсулы для замены только в образе и во всей
    капсуле. Вещи сверх бюджета не скрываются, а помечаются суммой перерасхода.
    """
    result = await run_with_limits(
        lambda: replace_item(session, body, llm), limiter, metrics, x_client_id, response
    )
    return result.response


@router.post("/review", response_model=LookReviewOut, summary="ИИ-разбор образа")
async def review(
    body: ReviewRequest,
    response: Response,
    session: Annotated[Session, Depends(get_session)],
    llm: Annotated[LLMClient, Depends(get_llm)],
    limiter: Annotated[DailyLimiter, Depends(get_look_ai_limiter)],
    metrics: Annotated[AIMetrics, Depends(get_metrics)],
    x_client_id: Annotated[str | None, Header()] = None,
) -> LookReviewOut:
    """Разбирает образ: посадка выбранных размеров и риск возврата, сочетаемость, советы."""
    result = await run_with_limits(
        lambda: review_look(session, body, llm), limiter, metrics, x_client_id, response
    )
    return result.response
