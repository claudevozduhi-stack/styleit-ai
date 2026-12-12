"""ИИ-разбор образа: посадка по сеткам брендов, сочетаемость и советы.

Посадку и риск возврата считает код (services/look_fit.py) — модель их только поясняет
и добавляет разбор цветов, фасонов и советы. В модель уходят числа мерок по зонам,
тип фигуры, цветотип, стиль, повод и факты товаров; ID клиента и тексты пользователя — нет.
Если ИИ недоступен, возвращается разбор посадки кодом (source = rules).
"""

import json
from dataclasses import dataclass

from sqlalchemy.orm import Session

from app.ai.client import LLMClient, Usage
from app.ai.prompts import load_prompt
from app.ai.retry import AI_ERRORS, ask_with_feedback
from app.schemas.body import BodyAnalysisOut
from app.schemas.look_review import AiLookReview, LookReviewOut, ReviewItemOut, ReviewRequest
from app.services.body_analysis import analyze_body
from app.services.look_context import LookItemFacts, load_look

MAX_ADVICE = 3
DISCLAIMER = (
    "Разбор носит справочный характер: посадка рассчитана по размерной сетке бренда, "
    "перед покупкой сверьтесь с таблицей размеров в магазине."
)


@dataclass(frozen=True)
class ReviewResult:
    """Ответ API и сведения о запросе к ИИ для обезличенной статистики."""

    response: LookReviewOut
    usage: Usage
    attempts: int
    ai_error: str | None


def _item_payload(item: LookItemFacts) -> dict[str, object]:
    """Факты одной вещи для модели: товар, выбранный размер и посадка по зонам."""
    return {
        "id": item.product.id,
        "slot": item.slot.value,
        "category": item.product.category,
        "title": item.product.title,
        "brand": item.product.brand.name,
        "color": item.product.color_name,
        "color_hex": item.product.color_hex,
        "price_kzt": item.product.price_kzt,
        "selected_size": item.selected.size_label,
        "recommended_size": item.recommended.size_label,
        "return_risk": item.fit.return_risk,
        "zones": [zone.model_dump(mode="json") for zone in item.selected.zones],
    }


def build_prompt(request: ReviewRequest, body: BodyAnalysisOut, look: list[LookItemFacts]) -> str:
    """JSON с фактами для модели: только числа, значения из списков и товары каталога."""
    payload = {
        "figure": request.measurements.gender,
        "body_type": body.body_type.value,
        "style": request.style.value,
        "occasion": request.occasion.value,
        "budget_kzt": request.budget_kzt,
        "look_total_kzt": sum(item.product.price_kzt for item in look),
        "color_season": request.color_season.value if request.color_season else None,
        "palette_hex": request.palette_hex,
        "items": [_item_payload(item) for item in look],
    }
    return json.dumps(payload, ensure_ascii=False)


def validate_review(review: AiLookReview, item_ids: list[int]) -> list[str]:
    """Проверяет ответ: ровно одно пояснение на каждую вещь и от 1 до 3 советов."""
    errors: list[str] = []
    answered = [comment.item_id for comment in review.items]
    if sorted(answered) != sorted(item_ids):
        errors.append(f"В items нужно ровно по одному пояснению на вещи с ID {item_ids}.")
    if not 1 <= len(review.advice) <= MAX_ADVICE:
        errors.append(f"Нужно от 1 до {MAX_ADVICE} советов, получено {len(review.advice)}.")
    return errors


def rules_fit_summary(look: list[LookItemFacts]) -> str:
    """Общий вывод по посадке без ИИ: перечисляет вещи с риском возврата."""
    risky = [item.product.title for item in look if item.fit.return_risk != "low"]
    if not risky:
        return "Все вещи образа в пределах размерных сеток брендов по вашим меркам."
    return (
        f"Риск возврата есть у вещей: {', '.join(risky)}. "
        "Посмотрите вывод по каждой вещи и сверьтесь с таблицей размеров магазина."
    )


def assemble(
    look: list[LookItemFacts],
    body: BodyAnalysisOut,
    review: AiLookReview | None,
    ai_error: str | None,
) -> LookReviewOut:
    """Собирает ответ API: посадка от кода, пояснения и советы — от модели, если она ответила."""
    comments = {c.item_id: c.comment for c in review.items} if review else {}
    return LookReviewOut(
        source="ai" if review else "rules",
        body_type=body.body_type,
        body_type_title=body.title,
        fit_summary=review.fit_summary if review else rules_fit_summary(look),
        items=[
            ReviewItemOut(**item.fit.model_dump(), comment=comments.get(item.product.id, ""))
            for item in look
        ],
        harmony=review.harmony if review else None,
        advice=review.advice if review else [],
        notice=f"{ai_error} Показан расчёт посадки без ИИ." if ai_error else None,
        disclaimer=DISCLAIMER,
    )


async def review_look(session: Session, request: ReviewRequest, llm: LLMClient) -> ReviewResult:
    """Полный сценарий разбора. Ошибка ИИ не ломает ответ: остаётся расчёт посадки кодом."""
    look = load_look(session, request)
    body = analyze_body(request.measurements)
    item_ids = request.item_ids()
    try:
        review, usage, attempts = await ask_with_feedback(
            llm,
            load_prompt("look_review_system"),
            build_prompt(request, body, look),
            AiLookReview,
            lambda reply: validate_review(reply, item_ids),
        )
    except AI_ERRORS as exc:
        response = assemble(look, body, None, str(exc))
        return ReviewResult(response, Usage(input_tokens=0, output_tokens=0), 1, str(exc))
    return ReviewResult(assemble(look, body, review, None), usage, attempts, None)
