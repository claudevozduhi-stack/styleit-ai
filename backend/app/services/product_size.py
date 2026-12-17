"""Размер любого товара каталога: одежда — по сетке бренда, остальное — без сетки.

Один вход для подбора кандидатов стилиста, замены вещи, разбора образа и примерки,
чтобы все они одинаково считали размер и не расходились в правилах.
"""

from dataclasses import dataclass

from sqlalchemy.orm import Session

from app.core.vocab import Category, Confidence
from app.models import Product
from app.repositories.size_charts import get_size_rows
from app.schemas.body import MeasurementsIn
from app.schemas.size import SizeOption
from app.services.free_size import free_size, is_free_size
from app.services.size_engine import SizeRow, describe, evaluate_sizes, pick_best

SizeRowsCache = dict[tuple[int, str, str], list[SizeRow]]


@dataclass(frozen=True)
class ProductSize:
    """Все варианты размера товара, лучший из них, уверенность и пояснение."""

    options: list[SizeOption]
    best: SizeOption
    confidence: Confidence
    note: str


def _size_rows(session: Session, product: Product, cache: SizeRowsCache | None) -> list[SizeRow]:
    """Сетка одного бренда, категории и пола загружается из БД один раз за запрос."""
    if cache is None:
        return get_size_rows(session, product)
    key = (product.brand_id, product.category, product.gender)
    if key not in cache:
        cache[key] = get_size_rows(session, product)
    return cache[key]


def size_product(
    session: Session,
    product: Product,
    measurements: MeasurementsIn,
    cache: SizeRowsCache | None = None,
) -> ProductSize | None:
    """Подбирает размер товара; None — у одежды нет размерной сетки."""
    category = Category(product.category)
    if is_free_size(category):
        size = free_size(category, measurements)
        return ProductSize([size.option], size.option, size.confidence, size.note)
    rows = _size_rows(session, product, cache)
    if not rows:
        return None
    options = evaluate_sizes(category, rows, measurements)
    best = pick_best(options)
    confidence, note = describe(best, options)
    return ProductSize(options, best, confidence, note)
