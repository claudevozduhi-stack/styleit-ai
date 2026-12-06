"""Схемы цветотипа: ответы анкеты и результат."""

import re
from enum import StrEnum

from pydantic import BaseModel, ConfigDict, field_validator

HEX_COLOR = re.compile(r"^#[0-9a-fA-F]{6}$")


class Undertone(StrEnum):
    """Подтон кожи. Если его не передали, сервер оценивает его по цвету волос и глаз."""

    WARM = "warm"
    COOL = "cool"
    NEUTRAL = "neutral"


class ColorSeason(StrEnum):
    """Сезонный цветотип."""

    SPRING = "spring"
    SUMMER = "summer"
    AUTUMN = "autumn"
    WINTER = "winter"


class ColorAnalysisIn(BaseModel):
    """Цвета кожи, волос и глаз (#RRGGBB) и необязательный подтон. Фото на сервер не передаётся.

    В анкете подтон больше не спрашивается: без него сервер оценивает подтон по волосам и глазам.
    Поле оставлено, чтобы старые клиенты с сохранённым подтоном продолжали работать.
    """

    model_config = ConfigDict(extra="forbid")

    undertone: Undertone | None = None
    skin_hex: str
    hair_hex: str
    eye_hex: str

    @field_validator("skin_hex", "hair_hex", "eye_hex")
    @classmethod
    def check_hex(cls, value: str) -> str:
        """Цвет в формате #RRGGBB."""
        if not HEX_COLOR.match(value):
            raise ValueError("цвет должен быть в формате #RRGGBB")
        return value.lower()


class ColorAnalysisOut(BaseModel):
    """Цветотип и палитра рекомендуемых цветов одежды."""

    season: ColorSeason
    title: str
    explanation: str
    palette_hex: list[str]
    avoid_hex: list[str]
