"""Обувь и аксессуары: условный размер, правила состава образа и отбор кандидатов."""

from types import SimpleNamespace
from typing import Any, cast

from app.core.vocab import Category, Confidence, Slot
from app.schemas.size import SizeOption
from app.schemas.stylist import AiCapsule, AiLook
from app.services.candidates import Candidate, _selection_groups
from app.services.capsule_rules import validate_capsule
from app.services.look_fit import assess_fit
from app.services.size_engine import (
    ONE_SIZE_LABEL,
    SHOE_SIZE_LABEL,
    describe,
    evaluate_sizes,
    one_size_rows,
    pick_best,
)
from tests.unit.test_size_engine import body

SLOTS = {
    "tshirt": Slot.TOP,
    "jeans": Slot.BOTTOM,
    "shoes": Slot.SHOES,
    "bag": Slot.ACCESSORY,
    "belt": Slot.ACCESSORY,
    "hat": Slot.ACCESSORY,
}


def candidate(item_id: int, category: str, price: int = 1000) -> Candidate:
    """Кандидат без БД: у товара только поля, которые читают правила."""
    product = SimpleNamespace(id=item_id, category=category, price_kzt=price)
    size = SizeOption(size_label="M", size_order=1, zones=[], score=0)
    return Candidate(
        product=cast(Any, product),
        slot=SLOTS[category],
        size=size,
        size_confidence=Confidence.HIGH,
        size_note="",
        palette_distance=0.0,
    )


CANDIDATES = {
    1: candidate(1, "tshirt"),
    2: candidate(2, "jeans"),
    3: candidate(3, "shoes"),
    4: candidate(4, "shoes"),
    5: candidate(5, "bag"),
    6: candidate(6, "bag"),
    7: candidate(7, "belt"),
    8: candidate(8, "hat"),
}


def check(*item_ids: int) -> list[str]:
    """Проверяет капсулу из одного образа с большим бюджетом."""
    look = AiLook(title="Тест", item_ids=list(item_ids), explanation="")
    return validate_capsule(AiCapsule(looks=[look], summary="", fit_advice=""), CANDIDATES, 10**6)


def test_look_with_shoes_and_two_accessories_is_valid() -> None:
    assert check(1, 2, 3, 5, 7) == []


def test_two_pairs_of_shoes_are_invalid() -> None:
    assert "больше одной пары обуви" in check(1, 2, 3, 4)[0]


def test_too_many_accessories_are_invalid() -> None:
    assert "больше 2 аксессуаров" in check(1, 2, 5, 7, 8)[0]


def test_two_bags_are_invalid() -> None:
    assert "одной категории" in check(1, 2, 5, 6)[0]


def test_accessory_alone_is_not_a_look() -> None:
    assert "верх и один низ" in check(3, 5)[0]


def test_one_size_rows_need_no_measurements() -> None:
    for category, label in ((Category.BAG, ONE_SIZE_LABEL), (Category.SHOES, SHOE_SIZE_LABEL)):
        options = evaluate_sizes(category, one_size_rows(category), body(140, 120, 150))
        best = pick_best(options)
        confidence, note = describe(best, options)
        assert best.size_label == label
        assert best.zones == []
        assert confidence == Confidence.HIGH
        assert note
        assert assess_fit(best, best).return_risk == "low"


def test_accessories_are_limited_per_category() -> None:
    belts = [candidate(100 + index, "belt") for index in range(6)]
    bags = [candidate(200 + index, "bag") for index in range(2)]
    groups = _selection_groups({Slot.ACCESSORY: belts + bags, Slot.SHOES: [CANDIDATES[3]]})
    assert set(groups) == {"belt", "bag", "shoes"}
    assert len(groups["belt"]) == 6


def test_accessory_is_replaced_only_by_same_category() -> None:
    from app.services.replacement_candidates import _same_place

    def product(category: str) -> Any:
        return SimpleNamespace(category=category)

    assert _same_place(product("bag"), product("bag"), Slot.ACCESSORY)
    assert not _same_place(product("belt"), product("bag"), Slot.ACCESSORY)
    assert _same_place(product("jeans"), product("trousers"), Slot.BOTTOM)
    assert not _same_place(product("shoes"), product("trousers"), Slot.BOTTOM)
