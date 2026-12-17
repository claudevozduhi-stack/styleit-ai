"""Размер обуви, головных уборов и аксессуаров — без размерной сетки по обхватам.

У одежды размер считает size_engine.py по сетке бренда. У остальных категорий сетки
обхватов нет, поэтому размер описывается так:
- обувь — привычный размер пользователя (EU) из мерок, если он указан;
- головной убор — один размер (у шапок, кепок и беретов он обычно единый);
- сумка и платок — размер не нужен;
- ремень — длину подбирают по обхвату талии.

Каждый вариант возвращается в той же форме, что и размер одежды (SizeOption, одна строка
без зон), поэтому капсула, примерка и разбор образа работают с ним без отдельных веток.
Модуль не обращается к БД.
"""

from dataclasses import dataclass

from app.core.vocab import CHART_SIZED_CATEGORIES, Category, Confidence
from app.schemas.body import MeasurementsIn
from app.schemas.size import SizeOption

ONE_SIZE_LABEL = "Единый"
NO_SIZE_LABEL = "Без размера"
OWN_SHOE_SIZE_LABEL = "Ваш размер"


@dataclass(frozen=True)
class FreeSize:
    """Размер вещи без сетки: подпись, уверенность и пояснение для пользователя."""

    option: SizeOption
    confidence: Confidence
    note: str


def is_free_size(category: Category) -> bool:
    """Подбирается ли размер категории без размерной сетки."""
    return category not in CHART_SIZED_CATEGORIES


def shoe_size_label(shoe_size_eu: float) -> str:
    """«38 EU» или «38.5 EU»."""
    return f"{shoe_size_eu:g} EU"


def _option(label: str) -> SizeOption:
    """Единственный вариант размера: зон посадки нет, штрафа нет."""
    return SizeOption(size_label=label, size_order=1, zones=[], score=0.0)


def _shoes(measurements: MeasurementsIn) -> FreeSize:
    """Обувь: привычный размер из мерок или просьба его указать."""
    if measurements.shoe_size_eu is None:
        return FreeSize(
            _option(OWN_SHOE_SIZE_LABEL),
            Confidence.MEDIUM,
            "Укажите размер обуви в мерках, и мы подставим его. "
            "Перед покупкой сверьтесь с таблицей размеров магазина.",
        )
    label = shoe_size_label(measurements.shoe_size_eu)
    return FreeSize(
        _option(label),
        Confidence.HIGH,
        f"Ваш размер обуви {label}. Длину стопы сверьте с таблицей размеров магазина.",
    )


def free_size(category: Category, measurements: MeasurementsIn) -> FreeSize:
    """Размер вещи без размерной сетки. Для одежды вызывать нельзя."""
    if not is_free_size(category):
        raise ValueError(f"У категории {category} размер считается по сетке бренда")
    if category == Category.SHOES:
        return _shoes(measurements)
    if category == Category.HAT:
        return FreeSize(
            _option(ONE_SIZE_LABEL),
            Confidence.HIGH,
            "Головной убор одного размера. Если сомневаетесь, сверьте обхват головы в магазине.",
        )
    if category == Category.BELT:
        return FreeSize(
            _option(ONE_SIZE_LABEL),
            Confidence.HIGH,
            f"Длину ремня выбирайте по обхвату талии ({measurements.waist_cm:.0f} см) "
            "по таблице магазина.",
        )
    return FreeSize(_option(NO_SIZE_LABEL), Confidence.HIGH, "Размер не нужен.")
