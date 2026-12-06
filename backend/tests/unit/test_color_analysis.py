"""Проверки определения цветотипа."""

import pytest

from app.schemas.color import ColorAnalysisIn, ColorSeason, Undertone
from app.services.color_analysis import UNDERTONE_TEXT, analyze_color, infer_undertone

LIGHT_SKIN, MEDIUM_SKIN = "#f1d3c2", "#c68c63"
BLOND, BROWN, BLACK = "#d8b26e", "#5a3a22", "#1b1612"


@pytest.mark.parametrize(
    ("undertone", "skin", "hair", "expected"),
    [
        (Undertone.WARM, LIGHT_SKIN, BLOND, ColorSeason.SPRING),
        (Undertone.WARM, MEDIUM_SKIN, BLACK, ColorSeason.AUTUMN),
        (Undertone.COOL, LIGHT_SKIN, BLOND, ColorSeason.SUMMER),
        (Undertone.COOL, LIGHT_SKIN, BLACK, ColorSeason.WINTER),
        (Undertone.NEUTRAL, LIGHT_SKIN, BLACK, ColorSeason.WINTER),
        (Undertone.NEUTRAL, LIGHT_SKIN, BLOND, ColorSeason.SUMMER),
    ],
)
def test_seasons(undertone: Undertone, skin: str, hair: str, expected: ColorSeason) -> None:
    data = ColorAnalysisIn(undertone=undertone, skin_hex=skin, hair_hex=hair, eye_hex="#4a6b8a")
    result = analyze_color(data)
    assert result.season == expected
    assert len(result.palette_hex) == 8


RED, GREY = "#b5532d", "#bfbfbf"
BLUE_EYES, GREEN_EYES, HAZEL_EYES, BROWN_EYES = "#4a6b8a", "#5f7a4a", "#8a6a3a", "#5a3a22"


@pytest.mark.parametrize(
    ("hair", "eyes", "expected"),
    [
        (RED, GREEN_EYES, Undertone.WARM),
        (BLOND, HAZEL_EYES, Undertone.WARM),
        (BLACK, HAZEL_EYES, Undertone.WARM),
        (GREY, BLUE_EYES, Undertone.COOL),
        (BLACK, BLUE_EYES, Undertone.COOL),
        (BLOND, BLUE_EYES, Undertone.NEUTRAL),
        (BLACK, BROWN_EYES, Undertone.NEUTRAL),
    ],
)
def test_infer_undertone(hair: str, eyes: str, expected: Undertone) -> None:
    assert infer_undertone(hair, eyes) == expected


@pytest.mark.parametrize(
    ("skin", "hair", "eyes", "expected"),
    [
        (LIGHT_SKIN, RED, GREEN_EYES, ColorSeason.SPRING),
        (MEDIUM_SKIN, BROWN, HAZEL_EYES, ColorSeason.AUTUMN),
        (LIGHT_SKIN, GREY, BLUE_EYES, ColorSeason.SUMMER),
        (LIGHT_SKIN, BLACK, BLUE_EYES, ColorSeason.WINTER),
    ],
)
def test_seasons_without_undertone(skin: str, hair: str, eyes: str, expected: ColorSeason) -> None:
    """Без вопроса о подтоне все четыре сезона по-прежнему достижимы."""
    result = analyze_color(ColorAnalysisIn(skin_hex=skin, hair_hex=hair, eye_hex=eyes))
    assert result.season == expected
    assert result.explanation.startswith(UNDERTONE_TEXT[expected_undertone(expected)])


def expected_undertone(season: ColorSeason) -> Undertone:
    """Подтон, с которым получается сезон в примерах выше."""
    return Undertone.WARM if season in (ColorSeason.SPRING, ColorSeason.AUTUMN) else Undertone.COOL
