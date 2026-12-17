"""Сценарий подбора размера: товар из каталога → его сетка (или размер без сетки) → расчёт."""

from sqlalchemy.orm import Session

from app.repositories.catalog import get_products_by_ids
from app.schemas.body import MeasurementsIn
from app.schemas.size import SizeRecommendation
from app.services.product_size import size_product


class ProductNotFoundError(LookupError):
    """Товара с таким ID нет в каталоге."""


class SizeChartMissingError(LookupError):
    """У товара нет размерной сетки (импорт это запрещает, но защищаемся явно)."""


def recommend_size(
    session: Session, product_id: int, measurements: MeasurementsIn
) -> SizeRecommendation:
    """Подбирает размер товара по меркам пользователя."""
    product = get_products_by_ids(session, [product_id]).get(product_id)
    if product is None:
        raise ProductNotFoundError(product_id)
    size = size_product(session, product, measurements)
    if size is None:
        raise SizeChartMissingError(product_id)
    return SizeRecommendation(
        product_id=product_id,
        recommended=size.best,
        confidence=size.confidence,
        note=size.note,
        options=size.options,
    )
