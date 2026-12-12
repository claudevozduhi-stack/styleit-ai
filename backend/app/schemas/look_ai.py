"""Общие схемы ИИ-функций страницы образа: замены вещи и разбора образа.

Запросы содержат только значения из списков и числа: свободного текста пользователя нет,
поэтому в промпт не может попасть чужая инструкция. Мерки приходят для расчёта и нигде
не сохраняются.
"""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.core.vocab import Confidence, Occasion, Style
from app.schemas.body import MeasurementsIn
from app.schemas.stylist import HEX_COLOR

MAX_LOOK_ITEMS = 4  # верх, низ, верхняя одежда и запас на будущие слоты

AiSource = Literal["ai", "rules"]


class LookItemIn(BaseModel):
    """Вещь текущего образа и размер, который пользователь выбрал на странице."""

    model_config = ConfigDict(extra="forbid")

    product_id: int = Field(gt=0)
    size_label: str = Field(min_length=1, max_length=20)


class LookContextIn(BaseModel):
    """Состав образа и параметры капсулы, общие для замены и разбора."""

    model_config = ConfigDict(extra="forbid")

    measurements: MeasurementsIn
    style: Style
    occasion: Occasion
    budget_kzt: int = Field(ge=5_000, le=2_000_000, description="Бюджет всей капсулы")
    palette_hex: list[str] = Field(default_factory=list, max_length=12)
    items: list[LookItemIn] = Field(min_length=1, max_length=MAX_LOOK_ITEMS)

    @field_validator("palette_hex")
    @classmethod
    def check_palette(cls, colors: list[str]) -> list[str]:
        """Каждый цвет палитры в формате #RRGGBB."""
        for color in colors:
            if not HEX_COLOR.match(color):
                raise ValueError(f"цвет {color!r} должен быть в формате #RRGGBB")
        return [color.lower() for color in colors]

    @field_validator("items")
    @classmethod
    def check_unique_items(cls, items: list[LookItemIn]) -> list[LookItemIn]:
        """Одна вещь не может входить в образ дважды."""
        if len({item.product_id for item in items}) != len(items):
            raise ValueError("вещь указана в образе дважды")
        return items

    def item_ids(self) -> list[int]:
        """ID вещей образа в порядке запроса."""
        return [item.product_id for item in self.items]


class ItemFitOut(BaseModel):
    """Посадка выбранного размера одной вещи, посчитанная кодом по сетке бренда."""

    product_id: int
    title: str
    brand: str
    size_label: str
    recommended_size: str
    confidence: Confidence
    return_risk: Literal["low", "medium", "high"]
    verdict: str = Field(description="Короткий вывод по зонам: где свободно, где тесно")
