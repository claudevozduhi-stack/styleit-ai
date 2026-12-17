"""Размер обуви, головных уборов и аксессуаров без размерной сетки."""

import pytest
from pydantic import ValidationError

from app.core.vocab import CATEGORY_SLOT, CHART_SIZED_CATEGORIES, Category, Confidence, Slot
from app.schemas.body import MeasurementsIn
from app.services.free_size import (
    NO_SIZE_LABEL,
    ONE_SIZE_LABEL,
    OWN_SHOE_SIZE_LABEL,
    free_size,
    is_free_size,
)

BODY = MeasurementsIn(
    gender="female", height_cm=166, weight_kg=57, chest_cm=90, waist_cm=70, hips_cm=95
)


def test_every_category_has_a_slot_and_clothes_have_charts() -> None:
    assert set(CATEGORY_SLOT) == set(Category)
    assert {category for category in Category if is_free_size(category)} == {
        Category.SHOES,
        Category.HAT,
        Category.BAG,
        Category.SCARF,
        Category.BELT,
    }
    assert all(CATEGORY_SLOT[category] in Slot for category in CHART_SIZED_CATEGORIES)


def test_shoes_use_own_size_from_measurements() -> None:
    size = free_size(Category.SHOES, BODY.model_copy(update={"shoe_size_eu": 38.5}))
    assert size.option.size_label == "38.5 EU"
    assert size.option.zones == []
    assert size.confidence == Confidence.HIGH
    assert "38.5 EU" in size.note


def test_shoes_without_size_ask_to_enter_it() -> None:
    size = free_size(Category.SHOES, BODY)
    assert size.option.size_label == OWN_SHOE_SIZE_LABEL
    assert size.confidence == Confidence.MEDIUM
    assert "Укажите размер обуви" in size.note


def test_accessories_have_one_or_no_size() -> None:
    assert free_size(Category.HAT, BODY).option.size_label == ONE_SIZE_LABEL
    assert free_size(Category.BAG, BODY).option.size_label == NO_SIZE_LABEL
    assert free_size(Category.SCARF, BODY).option.size_label == NO_SIZE_LABEL
    belt = free_size(Category.BELT, BODY)
    assert belt.option.size_label == ONE_SIZE_LABEL
    assert "70 см" in belt.note


def test_clothes_are_not_free_size() -> None:
    with pytest.raises(ValueError):
        free_size(Category.JEANS, BODY)


def test_shoe_size_must_be_whole_or_half() -> None:
    with pytest.raises(ValidationError):
        MeasurementsIn.model_validate({**BODY.model_dump(), "shoe_size_eu": 38.3})
