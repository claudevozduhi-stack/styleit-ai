"""Посадка выбранного размера и риск возврата — расчёт кодом, без ИИ.

Модуль не обращается к БД: на вход подаются оценки размеров из size_engine.
Этот же расчёт служит запасным разбором, если ИИ-сервис недоступен.
"""

from collections.abc import Sequence
from dataclasses import dataclass
from typing import Literal

from app.core.vocab import BodyZone, Confidence, Fit
from app.schemas.size import SizeOption, ZoneFit
from app.services.size_engine import (
    MEDIUM_CONFIDENCE_EXCESS_CM,
    ONE_SIZE_LABEL,
    ONE_SIZE_NOTE,
    SHOE_SIZE_LABEL,
    SHOE_SIZE_NOTE,
)

ReturnRisk = Literal["low", "medium", "high"]

ZONE_NAMES: dict[BodyZone, str] = {
    BodyZone.CHEST: "груди",
    BodyZone.WAIST: "талии",
    BodyZone.HIPS: "бёдрах",
    BodyZone.HEIGHT: "росту",
}


@dataclass(frozen=True)
class FitAssessment:
    """Итог по одной вещи: уверенность, риск возврата и короткий вывод."""

    confidence: Confidence
    return_risk: ReturnRisk
    verdict: str


def off_zones(option: SizeOption) -> list[ZoneFit]:
    """Зоны обхватов, где размер выходит за допуск сетки (рост влияет только на длину)."""
    return [zone for zone in option.zones if zone.fit != Fit.GOOD and zone.zone != BodyZone.HEIGHT]


def return_risk(zones: Sequence[ZoneFit]) -> ReturnRisk:
    """Тесная вещь возвращается чаще свободной; большой выход за сетку — высокий риск."""
    if not zones:
        return "low"
    tight = [zone for zone in zones if zone.fit == Fit.TIGHT]
    if any(zone.excess_cm > MEDIUM_CONFIDENCE_EXCESS_CM for zone in tight):
        return "high"
    if tight or any(abs(zone.excess_cm) > MEDIUM_CONFIDENCE_EXCESS_CM for zone in zones):
        return "medium"
    return "low"


def describe_zone(zone: ZoneFit) -> str:
    """«тесно в груди на 2.0 см» или «свободно в талии на 1.5 см»."""
    word = "тесно" if zone.fit == Fit.TIGHT else "свободно"
    return f"{word} в {ZONE_NAMES[zone.zone]} на {abs(zone.excess_cm):.1f} см"


def assess_fit(selected: SizeOption, recommended: SizeOption) -> FitAssessment:
    """Оценивает выбранный пользователем размер и сравнивает его с рекомендуемым."""
    if selected.size_label == SHOE_SIZE_LABEL and not selected.zones:
        return FitAssessment(confidence=Confidence.HIGH, return_risk="low", verdict=SHOE_SIZE_NOTE)
    if selected.size_label == ONE_SIZE_LABEL and not selected.zones:
        return FitAssessment(confidence=Confidence.HIGH, return_risk="low", verdict=ONE_SIZE_NOTE)
    zones = off_zones(selected)
    risk = return_risk(zones)
    if not zones:
        confidence = Confidence.HIGH
        verdict = f"Размер {selected.size_label} в пределах сетки бренда по всем меркам."
    else:
        confidence = Confidence.LOW if risk == "high" else Confidence.MEDIUM
        details = ", ".join(describe_zone(zone) for zone in zones)
        verdict = f"Размер {selected.size_label}: {details} за пределами сетки бренда."
    if selected.size_label != recommended.size_label:
        verdict += f" По сетке лучше подходит {recommended.size_label}."
    return FitAssessment(confidence=confidence, return_risk=risk, verdict=verdict)
