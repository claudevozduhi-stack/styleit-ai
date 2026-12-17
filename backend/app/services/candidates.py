"""Отбор товаров-кандидатов для стилиста.

ИИ получает не весь каталог, а короткий список вещей, которые уже точно
подходят: нужный пол и стиль, цена в бюджете, есть подходящий размер.
Так модель не может предложить вещь, которая не сядет или не по карману,
а запрос остаётся маленьким (важно для бесплатного лимита).
"""

from collections import defaultdict
from dataclasses import dataclass

from sqlalchemy.orm import Session

from app.core.vocab import CATEGORY_SLOT, Category, Confidence, Gender, Slot
from app.models import Product
from app.repositories.catalog import CatalogFilter, find_products
from app.schemas.size import SizeOption
from app.schemas.stylist import CapsuleRequest
from app.services.color import palette_distance
from app.services.product_size import SizeRowsCache, size_product

MAX_PER_SLOT = 8  # не больше стольких вещей каждого места в образе в промпте
MAX_CATALOG_SCAN = 1000  # верхняя граница просмотра каталога за один запрос


@dataclass(frozen=True)
class Candidate:
    """Товар, прошедший отбор, вместе с подобранным размером."""

    product: Product
    slot: Slot
    size: SizeOption
    size_confidence: Confidence
    size_note: str
    palette_distance: float


class NotEnoughCandidatesError(LookupError):
    """В каталоге нет вещей, из которых можно собрать хотя бы один образ."""


def _to_candidate(
    session: Session, product: Product, request: CapsuleRequest, cache: SizeRowsCache
) -> Candidate | None:
    """Подбирает размер; вещь без подходящего размера отбрасывается."""
    size = size_product(session, product, request.measurements, cache)
    if size is None or size.confidence == Confidence.LOW:
        return None
    return Candidate(
        product=product,
        slot=CATEGORY_SLOT[Category(product.category)],
        size=size.best,
        size_confidence=size.confidence,
        size_note=size.note,
        palette_distance=palette_distance(product.color_hex, request.palette_hex),
    )


def can_build_look(slots: set[Slot]) -> bool:
    """Можно ли собрать хотя бы один образ: верх + низ или платье (дополнения необязательны)."""
    return Slot.DRESS in slots or {Slot.TOP, Slot.BOTTOM} <= slots


def select_candidates(session: Session, request: CapsuleRequest) -> list[Candidate]:
    """Отбирает кандидатов и оставляет лучших по каждому типу вещи."""
    flt = CatalogFilter(
        gender=Gender(request.measurements.gender),
        style=request.style,
        max_price=request.budget_kzt,
    )
    _, products = find_products(session, flt, limit=MAX_CATALOG_SCAN, offset=0)

    cache: SizeRowsCache = {}
    by_slot: dict[Slot, list[Candidate]] = defaultdict(list)
    for product in products:
        candidate = _to_candidate(session, product, request, cache)
        if candidate is not None:
            by_slot[candidate.slot].append(candidate)

    if not can_build_look(set(by_slot)):
        raise NotEnoughCandidatesError(
            "В каталоге пока нет вещей, из которых можно собрать образ под ваши мерки, "
            "стиль и бюджет. Попробуйте другой стиль или увеличьте бюджет."
        )

    selected: list[Candidate] = []
    for items in by_slot.values():
        # Сначала уверенный размер, затем близость к палитре, затем цена.
        items.sort(
            key=lambda c: (
                c.size_confidence != Confidence.HIGH,
                c.palette_distance,
                c.product.price_kzt,
            )
        )
        selected.extend(items[:MAX_PER_SLOT])
    return selected
