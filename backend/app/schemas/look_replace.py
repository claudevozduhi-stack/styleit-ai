"""Схемы умной замены вещи: запрос, ответ модели и ответ API."""

from enum import StrEnum

from pydantic import BaseModel, Field, model_validator

from app.schemas.look_ai import AiSource, LookContextIn
from app.schemas.stylist import LookItemOut

MAX_CAPSULE_LOOKS = 40  # образы стилиста плюс сохранённые пользователем замены
MAX_ITEMS_PER_LOOK = 6
MAX_CHOICES = 3


class ReplaceWish(StrEnum):
    """Пожелание к замене. Только готовые варианты: текст пользователя в ИИ не уходит."""

    SIMILAR = "similar"  # другой вариант под этот образ
    CHEAPER = "cheaper"
    OTHER_COLOR = "other_color"
    OTHER_CUT = "other_cut"
    MORE_FORMAL = "more_formal"
    MORE_RELAXED = "more_relaxed"


class ReplaceRequest(LookContextIn):
    """Какую вещь образа заменить, с каким пожеланием и из каких образов состоит капсула."""

    replace_product_id: int = Field(gt=0)
    wish: ReplaceWish
    capsule_looks: list[list[int]] = Field(
        default_factory=list,
        max_length=MAX_CAPSULE_LOOKS,
        description="ID вещей каждого сохранённого образа капсулы: для пересчёта сметы",
    )

    @model_validator(mode="after")
    def check_replaced_in_look(self) -> "ReplaceRequest":
        """Заменять можно только вещь текущего образа."""
        if self.replace_product_id not in self.item_ids():
            raise ValueError("заменяемой вещи нет в образе")
        for look in self.capsule_looks:
            if not 1 <= len(look) <= MAX_ITEMS_PER_LOOK:
                raise ValueError(
                    f"образ капсулы должен содержать от 1 до {MAX_ITEMS_PER_LOOK} вещей"
                )
        return self


# --- Схема ответа модели. ---


class AiReplacementChoice(BaseModel):
    """Одна предложенная замена: только ID из списка кандидатов."""

    item_id: int = Field(description="ID товара из списка candidates")
    reason: str = Field(description="1–2 предложения: почему эта вещь подходит образу")


class AiReplacement(BaseModel):
    """Ответ модели: от 1 до 3 замен, лучшая первой."""

    choices: list[AiReplacementChoice] = Field(description="От 1 до 3 замен, лучшая первой")


# --- Ответ API. ---


class CapsuleTotalOut(BaseModel):
    """Смета капсулы после замены в одном из режимов."""

    total_kzt: int
    remaining_kzt: int = Field(description="Остаток бюджета; отрицательный — перерасход")
    over_budget_kzt: int = Field(description="На сколько выходит за бюджет, 0 — в бюджете")


class ReplacementOptionOut(BaseModel):
    """Предложенная вещь с причиной и пересчётом цен для обоих режимов замены."""

    item: LookItemOut
    reason: str
    price_diff_kzt: int = Field(description="Разница с ценой заменяемой вещи")
    look_total_kzt: int = Field(description="Цена образа после замены")
    look_only: CapsuleTotalOut = Field(description="Замена только в этом образе")
    everywhere: CapsuleTotalOut = Field(description="Замена во всех образах капсулы")


class ReplaceOut(BaseModel):
    """Ответ замены. source = rules, если ИИ недоступен и варианты подобраны правилами."""

    source: AiSource
    replaced_product_id: int
    look_total_kzt: int
    capsule_total_kzt: int
    budget_kzt: int
    options: list[ReplacementOptionOut]
    notice: str | None = None
