"""Пересчёт сметы капсулы при замене вещи: только в образе или во всей капсуле.

Правило то же, что у сметы стилиста: каждая разная вещь капсулы считается один раз.
Фронтенд сохраняет замену по тем же правилам (features/look-ai/swap.ts), поэтому
цифры на карточке совпадают с итоговой сметой. Модуль чистый и не обращается к БД.
"""

from collections.abc import Sequence

from app.schemas.look_replace import CapsuleTotalOut


def _swap(look: Sequence[int], old_id: int, new_id: int) -> list[int]:
    """Образ, в котором старая вещь заменена новой."""
    return [new_id if item_id == old_id else item_id for item_id in look]


def capsule_ids(looks: Sequence[Sequence[int]]) -> set[int]:
    """Все разные вещи капсулы."""
    return {item_id for look in looks for item_id in look}


def looks_after_everywhere(
    looks: Sequence[Sequence[int]], old_id: int, new_id: int
) -> list[list[int]]:
    """Вещь меняется во всех образах капсулы."""
    return [_swap(look, old_id, new_id) for look in looks]


def looks_after_look_only(
    looks: Sequence[Sequence[int]], current: Sequence[int], old_id: int, new_id: int
) -> list[list[int]]:
    """Меняется только текущий образ; если его нет среди образов капсулы, он добавляется."""
    current_set = set(current)
    result = [list(look) for look in looks]
    for index, look in enumerate(result):
        if set(look) == current_set:
            result[index] = _swap(look, old_id, new_id)
            return result
    return [*result, _swap(current, old_id, new_id)]


def totals(ids: set[int], prices: dict[int, int], budget_kzt: int) -> CapsuleTotalOut:
    """Сумма разных вещей, остаток бюджета и перерасход."""
    total = sum(prices[item_id] for item_id in ids)
    return CapsuleTotalOut(
        total_kzt=total,
        remaining_kzt=budget_kzt - total,
        over_budget_kzt=max(total - budget_kzt, 0),
    )
