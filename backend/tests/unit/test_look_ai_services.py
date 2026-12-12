"""Проверки чистых функций замены и разбора образа: посадка, смета, проверка ответов ИИ."""

import asyncio

import pytest

from app.ai.errors import AIInvalidResponseError
from app.ai.retry import ask_with_feedback
from app.core.vocab import BodyZone, Fit
from app.schemas.look_replace import AiReplacement, AiReplacementChoice
from app.schemas.look_review import AiAdvice, AiHarmony, AiItemComment, AiLookReview
from app.schemas.size import SizeOption, ZoneFit
from app.services.look_fit import assess_fit, return_risk
from app.services.look_review import validate_review
from app.services.replacement import validate_choices
from app.services.replacement_budget import (
    capsule_ids,
    looks_after_everywhere,
    looks_after_look_only,
    totals,
)
from tests.fakes import FakeLLM


def zone(name: BodyZone, excess: float) -> ZoneFit:
    """Зона с заданным выходом за допуск: >0 — тесно, <0 — свободно."""
    fit = Fit.GOOD if excess == 0 else (Fit.TIGHT if excess > 0 else Fit.LOOSE)
    return ZoneFit(zone=name, body_cm=90, size_min_cm=86, size_max_cm=92, excess_cm=excess, fit=fit)


def option(label: str, *zones: ZoneFit) -> SizeOption:
    """Размер с заданными зонами."""
    return SizeOption(size_label=label, size_order=1, zones=list(zones), score=0)


# --- Посадка и риск возврата ---


def test_good_fit_is_low_risk() -> None:
    size = option("S", zone(BodyZone.CHEST, 0), zone(BodyZone.HEIGHT, 4))
    result = assess_fit(size, size)
    assert result.return_risk == "low"
    assert result.confidence == "high"
    assert "по всем меркам" in result.verdict


def test_tight_fit_raises_risk_and_suggests_recommended_size() -> None:
    selected = option("S", zone(BodyZone.WAIST, 2.0))
    result = assess_fit(selected, option("M"))
    assert result.return_risk == "medium"
    assert "тесно в талии на 2.0 см" in result.verdict
    assert "лучше подходит M" in result.verdict


def test_risk_levels() -> None:
    assert return_risk([zone(BodyZone.CHEST, 3.5)]) == "high"
    assert return_risk([zone(BodyZone.CHEST, -3.5)]) == "medium"
    assert return_risk([zone(BodyZone.CHEST, -1.0)]) == "low"


# --- Смета при замене ---

LOOKS = [[1, 2], [1, 3]]
PRICES = {1: 5_000, 2: 13_000, 3: 15_000, 9: 8_000}


def test_replace_everywhere_removes_old_item() -> None:
    after = looks_after_everywhere(LOOKS, old_id=1, new_id=9)
    assert after == [[9, 2], [9, 3]]
    assert totals(capsule_ids(after), PRICES, 40_000).total_kzt == 36_000


def test_replace_in_look_keeps_old_item_used_elsewhere() -> None:
    after = looks_after_look_only(LOOKS, current=[2, 1], old_id=1, new_id=9)
    assert after == [[9, 2], [1, 3]]
    result = totals(capsule_ids(after), PRICES, 40_000)
    assert result.total_kzt == 41_000
    assert result.over_budget_kzt == 1_000
    assert result.remaining_kzt == -1_000


def test_replace_in_code_built_look_appends_new_look() -> None:
    after = looks_after_look_only(LOOKS, current=[3, 2], old_id=3, new_id=9)
    assert after == [[1, 2], [1, 3], [9, 2]]


# --- Проверка ответов ИИ ---


def replacement(*ids: int) -> AiReplacement:
    """Ответ модели с заданными заменами."""
    return AiReplacement(choices=[AiReplacementChoice(item_id=i, reason="Тест.") for i in ids])


def test_validate_choices() -> None:
    assert validate_choices(replacement(5, 6), {5, 6, 7}) == []
    assert "нет в списке" in validate_choices(replacement(5, 99), {5, 6})[0]
    assert "дважды" in validate_choices(replacement(5, 5), {5})[0]
    assert "от 1 до 3" in validate_choices(replacement(), {5})[0]
    assert "от 1 до 3" in validate_choices(replacement(1, 2, 3, 4), {1, 2, 3, 4})[0]


def review(*ids: int, advice: int = 1) -> AiLookReview:
    """Ответ модели с пояснениями к заданным вещам."""
    return AiLookReview(
        fit_summary="Сидит хорошо.",
        items=[AiItemComment(item_id=i, comment="Тест.") for i in ids],
        harmony=AiHarmony(rating="good", colors="Тест.", silhouettes="Тест."),
        advice=[AiAdvice(kind="styling", text="Тест.")] * advice,
    )


def test_validate_review() -> None:
    assert validate_review(review(1, 2), [2, 1]) == []
    assert "ровно по одному" in validate_review(review(1), [1, 2])[0]
    assert "ровно по одному" in validate_review(review(1, 1, 2), [1, 2])[0]
    assert "советов" in validate_review(review(1, advice=0), [1])[0]


def test_ask_with_feedback_retries_then_gives_up() -> None:
    llm = FakeLLM([replacement(99)] * 3)
    with pytest.raises(AIInvalidResponseError):
        asyncio.run(
            ask_with_feedback(
                llm, "system", "{}", AiReplacement, lambda r: validate_choices(r, {1})
            )
        )
    assert len(llm.calls) == 3
    _, messages = llm.calls[2]
    assert [m.role for m in messages] == ["user", "assistant", "user", "assistant", "user"]
