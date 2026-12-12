"""Умная замена вещи образа: кандидаты из каталога → языковая модель → проверка кодом.

Модель выбирает 1–3 замены строго по ID из короткого списка кандидатов того же слота.
В модель уходят только обезличенные факты: пол фигуры, тип фигуры, стиль, повод,
бюджет, палитра, пожелание из списка и товары. Мерки и ID клиента не отправляются.
Если ИИ недоступен, лучшие варианты подбираются правилами кода (source = rules).
"""

import json
from dataclasses import dataclass

from sqlalchemy.orm import Session

from app.ai.client import LLMClient, Usage
from app.ai.prompts import load_prompt
from app.ai.retry import AI_ERRORS, ask_with_feedback
from app.core.vocab import Confidence
from app.repositories.catalog import get_products_by_ids, to_product_out
from app.schemas.body import BodyAnalysisOut
from app.schemas.look_replace import (
    MAX_CHOICES,
    AiReplacement,
    AiReplacementChoice,
    CapsuleTotalOut,
    ReplacementOptionOut,
    ReplaceOut,
    ReplaceRequest,
    ReplaceWish,
)
from app.schemas.stylist import LookItemOut
from app.services.body_analysis import analyze_body
from app.services.look_context import LookItemFacts, LookItemNotFoundError, load_look
from app.services.replacement_budget import (
    capsule_ids,
    looks_after_everywhere,
    looks_after_look_only,
    totals,
)
from app.services.replacement_candidates import ReplacementCandidate, find_replacements

MAX_IN_BUDGET = 8  # столько вещей в бюджете попадает в промпт
MAX_OVER_BUDGET = 3  # и столько вещей сверх бюджета, ближайших к нему


class NoReplacementError(LookupError):
    """В каталоге нет вещей того же типа, которые подходят по размеру и пожеланию."""


@dataclass(frozen=True)
class PricedCandidate:
    """Кандидат с ценой образа и сметой капсулы в обоих режимах замены."""

    candidate: ReplacementCandidate
    look_total_kzt: int
    look_only: CapsuleTotalOut
    everywhere: CapsuleTotalOut

    @property
    def over_budget_kzt(self) -> int:
        """Перерасход в более выгодном режиме: 0 — замена укладывается в бюджет."""
        return min(self.look_only.over_budget_kzt, self.everywhere.over_budget_kzt)


@dataclass(frozen=True)
class ReplaceResult:
    """Ответ API и сведения о запросе к ИИ для обезличенной статистики."""

    response: ReplaceOut
    usage: Usage
    attempts: int
    ai_error: str | None


@dataclass(frozen=True)
class CapsuleState:
    """Образы капсулы до замены и цены всех её вещей из каталога."""

    looks: list[list[int]]
    prices: dict[int, int]


def load_capsule_state(session: Session, request: ReplaceRequest) -> CapsuleState:
    """Цены вещей капсулы берутся из каталога; текущий образ входит в капсулу всегда."""
    looks = [list(look) for look in request.capsule_looks]
    ids = capsule_ids([*looks, request.item_ids()])
    products = get_products_by_ids(session, sorted(ids))
    missing = sorted(ids - set(products))
    if missing:
        raise LookItemNotFoundError(f"Вещей {missing} нет в каталоге. Пересоберите капсулу.")
    return CapsuleState(looks, {item_id: p.price_kzt for item_id, p in products.items()})


def price_candidate(
    request: ReplaceRequest, state: CapsuleState, candidate: ReplacementCandidate
) -> PricedCandidate:
    """Считает цену образа и смету капсулы, если поставить эту вещь вместо текущей."""
    old_id, new_id, current = request.replace_product_id, candidate.product.id, request.item_ids()
    prices = {**state.prices, new_id: candidate.product.price_kzt}
    with_current = [*state.looks, current]
    everywhere = looks_after_everywhere(with_current, old_id, new_id)
    look_only = looks_after_look_only(state.looks, current, old_id, new_id)
    return PricedCandidate(
        candidate=candidate,
        look_total_kzt=sum(prices[i] for i in current if i != old_id) + prices[new_id],
        look_only=totals(capsule_ids(look_only), prices, request.budget_kzt),
        everywhere=totals(capsule_ids(everywhere), prices, request.budget_kzt),
    )


def shortlist(priced: list[PricedCandidate]) -> list[PricedCandidate]:
    """Лучшие в бюджете плюс несколько ближайших к бюджету: их покажем с пометкой."""
    within = [p for p in priced if p.over_budget_kzt == 0][:MAX_IN_BUDGET]
    over = sorted((p for p in priced if p.over_budget_kzt > 0), key=lambda p: p.over_budget_kzt)
    return within + over[:MAX_OVER_BUDGET]


def build_prompt(
    request: ReplaceRequest,
    body: BodyAnalysisOut,
    look: list[LookItemFacts],
    options: list[PricedCandidate],
) -> str:
    """JSON с фактами для модели. Только обезличенные данные и значения из списков."""
    payload = {
        "wish": request.wish.value,
        "figure": request.measurements.gender,
        "body_type": body.body_type.value,
        "style": request.style.value,
        "occasion": request.occasion.value,
        "budget_kzt": request.budget_kzt,
        "palette_hex": request.palette_hex,
        "look": [
            {
                "id": item.product.id,
                "slot": item.slot.value,
                "category": item.product.category,
                "title": item.product.title,
                "brand": item.product.brand.name,
                "color": item.product.color_name,
                "color_hex": item.product.color_hex,
                "price_kzt": item.product.price_kzt,
                "to_replace": item.product.id == request.replace_product_id,
            }
            for item in look
        ],
        "candidates": [
            {
                "id": p.candidate.product.id,
                "category": p.candidate.product.category,
                "title": p.candidate.product.title,
                "brand": p.candidate.product.brand.name,
                "color": p.candidate.product.color_name,
                "color_hex": p.candidate.product.color_hex,
                "style_tags": p.candidate.product.style_tags.split(","),
                "price_kzt": p.candidate.product.price_kzt,
                "size": p.candidate.size.size_label,
                "size_confidence": p.candidate.size_confidence.value,
                "over_budget_kzt": p.over_budget_kzt,
            }
            for p in options
        ],
    }
    return json.dumps(payload, ensure_ascii=False)


def validate_choices(answer: AiReplacement, allowed: set[int]) -> list[str]:
    """Проверяет ответ модели: от 1 до 3 замен, только ID кандидатов, без повторов."""
    ids = [choice.item_id for choice in answer.choices]
    if not 1 <= len(ids) <= MAX_CHOICES:
        return [f"Нужно от 1 до {MAX_CHOICES} замен, получено {len(ids)}."]
    errors: list[str] = []
    unknown = [item_id for item_id in ids if item_id not in allowed]
    if unknown:
        errors.append(f"ID {unknown} нет в списке candidates.")
    if len(set(ids)) != len(ids):
        errors.append("Одна и та же вещь предложена дважды.")
    return errors


def rules_reason(priced: PricedCandidate, replaced_price: int, wish: ReplaceWish) -> str:
    """Причина замены без ИИ: только проверяемые факты из каталога и сетки."""
    candidate = priced.candidate
    size_word = "уверенно" if candidate.size_confidence == Confidence.HIGH else "с оговорками"
    parts = [f"Размер {candidate.size.size_label} подходит {size_word}"]
    if candidate.palette_distance < 1:
        parts.append(f"цвет «{candidate.product.color_name}» близок к вашей палитре")
    difference = replaced_price - candidate.product.price_kzt
    if wish == ReplaceWish.CHEAPER and difference > 0:
        parts.append(f"дешевле на {difference} ₸")
    return ", ".join(parts) + "."


def rules_choices(
    options: list[PricedCandidate], request: ReplaceRequest, replaced_price: int
) -> list[AiReplacementChoice]:
    """Лучшие варианты по правилам кода, если ИИ недоступен."""
    return [
        AiReplacementChoice(
            item_id=p.candidate.product.id, reason=rules_reason(p, replaced_price, request.wish)
        )
        for p in options[:MAX_CHOICES]
    ]


def to_option(priced: PricedCandidate, reason: str, replaced_price: int) -> ReplacementOptionOut:
    """Вариант замены в ответе API."""
    candidate = priced.candidate
    return ReplacementOptionOut(
        item=LookItemOut(
            product=to_product_out(candidate.product),
            recommended_size=candidate.size.size_label,
            size_confidence=candidate.size_confidence,
            size_note=candidate.size_note,
        ),
        reason=reason,
        price_diff_kzt=candidate.product.price_kzt - replaced_price,
        look_total_kzt=priced.look_total_kzt,
        look_only=priced.look_only,
        everywhere=priced.everywhere,
    )


async def choose(
    llm: LLMClient,
    request: ReplaceRequest,
    look: list[LookItemFacts],
    options: list[PricedCandidate],
    replaced_price: int,
) -> tuple[list[AiReplacementChoice], Usage, int, str | None]:
    """Спрашивает модель; при сбое ИИ возвращает варианты правил и текст ошибки."""
    allowed = {p.candidate.product.id for p in options}
    try:
        answer, usage, attempts = await ask_with_feedback(
            llm,
            load_prompt("look_replace_system"),
            build_prompt(request, analyze_body(request.measurements), look, options),
            AiReplacement,
            lambda reply: validate_choices(reply, allowed),
        )
    except AI_ERRORS as exc:
        choices = rules_choices(options, request, replaced_price)
        return choices, Usage(input_tokens=0, output_tokens=0), 1, str(exc)
    return answer.choices, usage, attempts, None


async def replace_item(session: Session, request: ReplaceRequest, llm: LLMClient) -> ReplaceResult:
    """Полный сценарий замены. Ошибка ИИ не ломает ответ: варианты подбираются правилами."""
    look = load_look(session, request)
    state = load_capsule_state(session, request)
    replaced = next(i.product for i in look if i.product.id == request.replace_product_id)
    found = find_replacements(session, request, replaced)
    if not found:
        raise NoReplacementError(
            "В каталоге нет подходящих вещей на замену под ваши мерки и это пожелание. "
            "Попробуйте другое пожелание."
        )
    options = shortlist([price_candidate(request, state, c) for c in found])
    by_id = {p.candidate.product.id: p for p in options}
    choices, usage, attempts, ai_error = await choose(
        llm, request, look, options, replaced.price_kzt
    )
    current_capsule = capsule_ids([*state.looks, request.item_ids()])
    response = ReplaceOut(
        source="rules" if ai_error else "ai",
        replaced_product_id=replaced.id,
        look_total_kzt=sum(i.product.price_kzt for i in look),
        capsule_total_kzt=sum(state.prices[i] for i in current_capsule),
        budget_kzt=request.budget_kzt,
        options=[to_option(by_id[c.item_id], c.reason, replaced.price_kzt) for c in choices],
        notice=f"{ai_error} Варианты подобраны по правилам, без ИИ." if ai_error else None,
    )
    return ReplaceResult(response=response, usage=usage, attempts=attempts, ai_error=ai_error)
