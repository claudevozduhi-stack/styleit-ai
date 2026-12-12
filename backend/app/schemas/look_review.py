"""Схемы ИИ-разбора образа: запрос, ответ модели и ответ API."""

from typing import Literal

from pydantic import BaseModel, Field

from app.core.vocab import BodyType
from app.schemas.color import ColorSeason
from app.schemas.look_ai import AiSource, ItemFitOut, LookContextIn


class ReviewRequest(LookContextIn):
    """Образ с выбранными размерами, мерки, цветотип и повод для разбора."""

    color_season: ColorSeason | None = None


# --- Схема ответа модели. Вердикт посадки и риск возврата считает код, модель их поясняет. ---


class AiItemComment(BaseModel):
    """Пояснение модели к посадке одной вещи."""

    item_id: int = Field(description="ID вещи из списка items")
    comment: str = Field(description="1–2 предложения о посадке по зонам и риске возврата")


class AiHarmony(BaseModel):
    """Сочетаемость вещей образа."""

    rating: Literal["good", "fair", "weak"] = Field(description="Общая оценка сочетаемости")
    colors: str = Field(description="1–2 предложения о сочетании цветов и цветотипе")
    silhouettes: str = Field(description="1–2 предложения о сочетании фасонов и фигуре")


class AiAdvice(BaseModel):
    """Один совет по стилизации или экономии."""

    kind: Literal["styling", "savings"]
    text: str = Field(description="Одно-два предложения, конкретно и по делу")


class AiLookReview(BaseModel):
    """Ответ модели целиком."""

    fit_summary: str = Field(description="1–2 предложения: общий вывод по посадке образа")
    items: list[AiItemComment] = Field(description="По одному пояснению на каждую вещь")
    harmony: AiHarmony
    advice: list[AiAdvice] = Field(description="От 1 до 3 советов")


# --- Ответ API. ---


class ReviewItemOut(ItemFitOut):
    """Посадка вещи и пояснение к ней."""

    comment: str


class LookReviewOut(BaseModel):
    """Разбор образа. source = rules: ИИ недоступен, показан только расчёт посадки кодом."""

    source: AiSource
    body_type: BodyType
    body_type_title: str
    fit_summary: str
    items: list[ReviewItemOut]
    harmony: AiHarmony | None
    advice: list[AiAdvice]
    notice: str | None = None
    disclaimer: str
