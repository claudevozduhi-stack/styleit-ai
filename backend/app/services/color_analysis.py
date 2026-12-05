"""Определение сезонного цветотипа по цветам кожи, волос и глаз.

Подтон (тёплый, холодный, нейтральный) у пользователя не спрашивается, а оценивается
по волосам и глазам (`infer_undertone`): золотистые и рыжие волосы, зелёные и ореховые
глаза — признаки тёплого подтона; седые волосы и голубые или серые глаза — холодного.
Если признаков поровну или их нет, подтон нейтральный.

Используется классическая сезонная система: тёплый подтон даёт весну или
осень, холодный — лето или зиму. Между ними выбирают по глубине (насколько
тёмные волосы) и контрасту между волосами и кожей. Нейтральный подтон
решается по контрасту: высокий — зима или осень, мягкий — лето или весна.

Яркость цветов считается в пространстве CIE Lab (L* — воспринимаемая светлота),
а не по RGB, потому что так она ближе к восприятию глазом.

Палитры подготовлены командой (дизайнер) и одинаковы для всех пользователей
одного цветотипа.
"""

from app.schemas.color import ColorAnalysisIn, ColorAnalysisOut, ColorSeason, Undertone
from app.services.color import hex_to_rgb

DARK_HAIR_L = 35.0  # волосы темнее этого L* считаются тёмными
HIGH_CONTRAST_L = 45.0  # разница светлоты кожи и волос выше этой — высокий контраст

PALETTES: dict[ColorSeason, tuple[str, str, list[str], list[str]]] = {
    ColorSeason.SPRING: (
        "Весна",
        "Вам идут чистые тёплые светлые цвета.",
        ["#f6d6a8", "#f4a261", "#e76f51", "#ffd166", "#a7c957", "#76c7c0", "#f2e8cf", "#c8553d"],
        ["#000000", "#4b4b6b", "#7d7d7d"],
    ),
    ColorSeason.SUMMER: (
        "Лето",
        "Вам идут приглушённые прохладные цвета.",
        ["#b8c5d6", "#9aa9c9", "#c9a7c7", "#e8c3c9", "#8fa8a0", "#d9d9d6", "#6b7b8c", "#f4eef0"],
        ["#ff7f11", "#c8553d", "#000000"],
    ),
    ColorSeason.AUTUMN: (
        "Осень",
        "Вам идут глубокие тёплые природные цвета.",
        ["#8c5a3c", "#b5651d", "#d8c3a5", "#6b6b3a", "#a3a380", "#7f3c2d", "#e0a458", "#3f4a3c"],
        ["#ff69b4", "#b8c5d6", "#ffffff"],
    ),
    ColorSeason.WINTER: (
        "Зима",
        "Вам идут чистые яркие и глубокие холодные цвета.",
        ["#000000", "#ffffff", "#1f2a44", "#8b0000", "#4b0082", "#0f5257", "#c0c0c0", "#d7263d"],
        ["#e0a458", "#d8c3a5", "#a3a380"],
    ),
}


# Пороги признаков подтона в CIE Lab (b* — ось «синий − жёлтый», C* — насыщенность).
WARM_HAIR_B = 25.0  # волосы желтее этого b* — золотистые или рыжие (блонд, русый, рыжий)
GREY_HAIR_CHROMA = 6.0  # волосы бледнее этой насыщенности при L* выше GREY_HAIR_L — седые
GREY_HAIR_L = 50.0
WARM_EYE_B = 20.0  # глаза желтее этого b* и светлее WARM_EYE_L — зелёные или ореховые
WARM_EYE_L = 40.0
COOL_EYE_B = 0.0  # глаза с b* ниже нуля — голубые или серые

# Опорный белый D65 и константы перевода XYZ → Lab.
WHITE_X, WHITE_Z = 0.95047, 1.08883
LAB_EPSILON = 216 / 24389
LAB_KAPPA = 24389 / 27


def _to_lab(color: str) -> tuple[float, float, float]:
    """Переводит #RRGGBB (sRGB) в CIE Lab: (L*, a*, b*), L* от 0 (чёрный) до 100 (белый)."""

    def linear(channel: int) -> float:
        value = channel / 255
        return value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055) ** 2.4

    def pivot(value: float) -> float:
        return value ** (1 / 3) if value > LAB_EPSILON else (LAB_KAPPA * value + 16) / 116

    red, green, blue = (linear(channel) for channel in hex_to_rgb(color))
    x = pivot((0.4124 * red + 0.3576 * green + 0.1805 * blue) / WHITE_X)
    y = pivot(0.2126 * red + 0.7152 * green + 0.0722 * blue)
    z = pivot((0.0193 * red + 0.1192 * green + 0.9505 * blue) / WHITE_Z)
    return 116 * y - 16, 500 * (x - y), 200 * (y - z)


def _lightness(color: str) -> float:
    """Светлота L* по CIE Lab для цвета #RRGGBB."""
    return _to_lab(color)[0]


def _hair_signal(hair_hex: str) -> int:
    """Признак подтона по волосам: +1 тёплый, −1 холодный, 0 — не говорит ни о чём."""
    lightness, a_axis, b_axis = _to_lab(hair_hex)
    if b_axis >= WARM_HAIR_B:
        return 1
    if (a_axis**2 + b_axis**2) ** 0.5 < GREY_HAIR_CHROMA and lightness > GREY_HAIR_L:
        return -1
    return 0


def _eye_signal(eye_hex: str) -> int:
    """Признак подтона по глазам: +1 тёплый, −1 холодный, 0 — карие, нейтральные."""
    lightness, _, b_axis = _to_lab(eye_hex)
    if b_axis < COOL_EYE_B:
        return -1
    if b_axis >= WARM_EYE_B and lightness >= WARM_EYE_L:
        return 1
    return 0


def infer_undertone(hair_hex: str, eye_hex: str) -> Undertone:
    """Оценивает подтон по волосам и глазам: перевес тёплых или холодных признаков."""
    score = _hair_signal(hair_hex) + _eye_signal(eye_hex)
    if score > 0:
        return Undertone.WARM
    if score < 0:
        return Undertone.COOL
    return Undertone.NEUTRAL


UNDERTONE_TEXT = {
    Undertone.WARM: "Тёплый подтон",
    Undertone.COOL: "Холодный подтон",
    Undertone.NEUTRAL: "Нейтральный подтон",
}


def _features(data: ColorAnalysisIn) -> tuple[bool, bool]:
    """Возвращает (тёмные ли волосы, высокий ли контраст волос и кожи)."""
    hair_l = _lightness(data.hair_hex)
    contrast = abs(_lightness(data.skin_hex) - hair_l)
    return hair_l < DARK_HAIR_L, contrast > HIGH_CONTRAST_L


def _undertone(data: ColorAnalysisIn) -> Undertone:
    """Подтон из запроса, а если его нет — оценка по волосам и глазам."""
    return data.undertone or infer_undertone(data.hair_hex, data.eye_hex)


def classify_season(data: ColorAnalysisIn) -> ColorSeason:
    """Выбирает сезон по подтону, глубине волос и контрасту волос и кожи."""
    is_dark, is_contrast = _features(data)
    undertone = _undertone(data)

    if undertone == Undertone.WARM:
        return ColorSeason.AUTUMN if is_dark else ColorSeason.SPRING
    if undertone == Undertone.COOL:
        return ColorSeason.WINTER if is_dark or is_contrast else ColorSeason.SUMMER
    if is_contrast:
        return ColorSeason.WINTER if is_dark else ColorSeason.AUTUMN
    return ColorSeason.SUMMER if not is_dark else ColorSeason.AUTUMN


def analyze_color(data: ColorAnalysisIn) -> ColorAnalysisOut:
    """Определяет цветотип и возвращает его палитру."""
    season = classify_season(data)
    title, palette_text, palette, avoid = PALETTES[season]
    is_dark, is_contrast = _features(data)
    hair_text = "тёмные волосы" if is_dark else "светлые или средние волосы"
    contrast_text = "высокий контраст" if is_contrast else "мягкий контраст"
    features = f"{UNDERTONE_TEXT[_undertone(data)]}, {hair_text}, {contrast_text}."
    return ColorAnalysisOut(
        season=season,
        title=title,
        explanation=f"{features} {palette_text}",
        palette_hex=palette,
        avoid_hex=avoid,
    )
