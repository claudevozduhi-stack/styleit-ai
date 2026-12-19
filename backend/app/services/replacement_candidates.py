"""Кандидаты на замену вещи образа: тот же слот, подходящий размер, пожелание пользователя.

Отбор повторяет основной подбор стилиста (services/candidates.py): пол, стиль, размер
по сетке бренда без «низкой» уверенности и близость к палитре. Бюджет здесь не отсекает
вещи: сколько замена добавит к смете, считает services/replacement.py.
"""

from dataclasses import dataclass

from sqlalchemy.orm import Session

from app.core.vocab import CATEGORY_SLOT, Category, Confidence, Gender, Slot, Style
from app.models import Product
from app.repositories.catalog import CatalogFilter, find_products
from app.repositories.size_charts import get_size_rows
from app.schemas.look_replace import ReplaceRequest, ReplaceWish
from app.schemas.size import SizeOption
from app.services.color import palette_distance
from app.services.size_engine import SizeRow, describe, evaluate_sizes, pick_best

MAX_CATALOG_SCAN = 1000  # верхняя граница просмотра каталога за один запрос
FORMAL_STYLES = {Style.OFFICE.value, Style.EVENING.value}
RELAXED_STYLES = {Style.CASUAL.value, Style.STREET.value, Style.SPORT.value}


@dataclass(frozen=True)
class ReplacementCandidate:
    """Вещь, которой можно заменить текущую, с подобранным размером."""

    product: Product
    size: SizeOption
    size_confidence: Confidence
    size_note: str
    palette_distance: float


def _size_candidate(
    session: Session,
    product: Product,
    request: ReplaceRequest,
    cache: dict[tuple[int, str, str], list[SizeRow]],
) -> ReplacementCandidate | None:
    """Подбирает размер; вещь без размера или с низкой уверенностью отбрасывается."""
    key = (product.brand_id, product.category, product.gender)
    if key not in cache:
        cache[key] = get_size_rows(session, product)
    rows = cache[key]
    if not rows:
        return None
    options = evaluate_sizes(Category(product.category), rows, request.measurements)
    best = pick_best(options)
    confidence, note = describe(best, options)
    if confidence == Confidence.LOW:
        return None
    return ReplacementCandidate(
        product=product,
        size=best,
        size_confidence=confidence,
        size_note=note,
        palette_distance=palette_distance(product.color_hex, request.palette_hex),
    )


def _matches_wish(product: Product, replaced: Product, wish: ReplaceWish) -> bool:
    """Жёсткие условия пожелания: дешевле — строго дешевле, другой цвет — другой цвет."""
    if wish == ReplaceWish.CHEAPER:
        return product.price_kzt < replaced.price_kzt
    if wish == ReplaceWish.OTHER_COLOR:
        return product.color_hex.lower() != replaced.color_hex.lower()
    return True


def _style_filter(request: ReplaceRequest) -> Style | None:
    """«Строже» и «проще» выходят за выбранный стиль, остальные пожелания — нет."""
    if request.wish in (ReplaceWish.MORE_FORMAL, ReplaceWish.MORE_RELAXED):
        return None
    return request.style


def _wish_rank(candidate: ReplacementCandidate, replaced: Product, wish: ReplaceWish) -> float:
    """Мягкое предпочтение пожелания: меньше — лучше."""
    tags = set(candidate.product.style_tags.split(","))
    if wish == ReplaceWish.CHEAPER:
        return float(candidate.product.price_kzt)
    if wish == ReplaceWish.MORE_FORMAL:
        return 0.0 if tags & FORMAL_STYLES else 1.0
    if wish == ReplaceWish.MORE_RELAXED:
        return 0.0 if tags & RELAXED_STYLES else 1.0
    if wish == ReplaceWish.OTHER_CUT:
        return 0.0 if candidate.product.category != replaced.category else 1.0
    return 0.0


def _same_place(product: Product, replaced: Product, slot: Slot) -> bool:
    """Та же роль в образе: тот же слот, а у аксессуара ещё и та же категория."""
    if CATEGORY_SLOT[Category(product.category)] != slot:
        return False
    return slot != Slot.ACCESSORY or product.category == replaced.category


def find_replacements(
    session: Session, request: ReplaceRequest, replaced: Product
) -> list[ReplacementCandidate]:
    """Все подходящие замены того же слота, лучшие первыми."""
    slot: Slot = CATEGORY_SLOT[Category(replaced.category)]
    flt = CatalogFilter(gender=Gender(request.measurements.gender), style=_style_filter(request))
    _, products = find_products(session, flt, limit=MAX_CATALOG_SCAN, offset=0)
    look_ids = set(request.item_ids())
    cache: dict[tuple[int, str, str], list[SizeRow]] = {}
    found: list[ReplacementCandidate] = []
    for product in products:
        if product.id in look_ids or not _same_place(product, replaced, slot):
            continue
        if not _matches_wish(product, replaced, request.wish):
            continue
        candidate = _size_candidate(session, product, request, cache)
        if candidate is not None:
            found.append(candidate)
    found.sort(
        key=lambda c: (
            c.size_confidence != Confidence.HIGH,
            _wish_rank(c, replaced, request.wish),
            c.palette_distance,
            c.product.price_kzt,
        )
    )
    return found
