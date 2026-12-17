"""Загрузка образа со страницы /looks/:id: товары из каталога и посадка выбранных размеров.

Цены, бренды и размерные сетки сервер берёт из каталога сам, а не из запроса:
клиенту доверяем только ID вещей и выбранные размеры.
"""

from dataclasses import dataclass

from sqlalchemy.orm import Session

from app.core.vocab import CATEGORY_SLOT, Category, Slot
from app.models import Product
from app.repositories.catalog import get_products_by_ids
from app.schemas.look_ai import ItemFitOut, LookContextIn, LookItemIn
from app.schemas.size import SizeOption
from app.services.free_size import is_free_size
from app.services.look_fit import FitAssessment, assess_fit
from app.services.product_size import ProductSize, size_product


class LookItemNotFoundError(LookupError):
    """Вещи образа нет в каталоге (каталог обновился или ID неверный)."""


class LookSizeError(ValueError):
    """Выбранного размера нет в сетке бренда или у вещи нет сетки."""


@dataclass(frozen=True)
class LookItemFacts:
    """Вещь образа с оценкой выбранного и рекомендуемого размеров."""

    product: Product
    slot: Slot
    selected: SizeOption
    recommended: SizeOption
    fit: ItemFitOut


def _selected_option(
    product: Product, item: LookItemIn, size: ProductSize, free: bool
) -> SizeOption:
    """Выбранный размер из сетки. Без сетки вариант один: его и берём, даже если подпись
    устарела (например, размер обуви указали в мерках уже после сборки капсулы)."""
    if free:
        return size.best
    selected = next((o for o in size.options if o.size_label == item.size_label), None)
    if selected is None:
        raise LookSizeError(f"Размера {item.size_label} нет в сетке вещи «{product.title}».")
    return selected


def _assessment(selected: SizeOption, size: ProductSize, free: bool) -> FitAssessment:
    """Посадка одежды по зонам; у вещей без сетки — пояснение к размеру и низкий риск."""
    if free:
        return FitAssessment(confidence=size.confidence, return_risk="low", verdict=size.note)
    return assess_fit(selected, size.best)


def _item_facts(
    session: Session, product: Product, item: LookItemIn, request: LookContextIn
) -> LookItemFacts:
    """Оценивает выбранный и рекомендуемый размеры одной вещи."""
    size = size_product(session, product, request.measurements)
    if size is None:
        raise LookSizeError(f"Для вещи «{product.title}» нет размерной сетки.")
    category = Category(product.category)
    free = is_free_size(category)
    selected = _selected_option(product, item, size, free)
    assessment = _assessment(selected, size, free)
    fit = ItemFitOut(
        product_id=product.id,
        title=product.title,
        brand=product.brand.name,
        size_label=selected.size_label,
        recommended_size=size.best.size_label,
        confidence=assessment.confidence,
        return_risk=assessment.return_risk,
        verdict=assessment.verdict,
    )
    return LookItemFacts(product, CATEGORY_SLOT[category], selected, size.best, fit)


def load_look(session: Session, request: LookContextIn) -> list[LookItemFacts]:
    """Загружает все вещи образа в порядке запроса."""
    products = get_products_by_ids(session, request.item_ids())
    missing = [item_id for item_id in request.item_ids() if item_id not in products]
    if missing:
        raise LookItemNotFoundError(f"Вещей {missing} нет в каталоге. Пересоберите капсулу.")
    return [
        _item_facts(session, products[item.product_id], item, request) for item in request.items
    ]
