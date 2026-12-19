// Рисунок ткани: клетка, «гусиная лапка», полоски, горошек, рубчик, вязаные «косы»,
// мелкий цветочный принт или ажур. Рисунок
// узнаётся по названию товара (каталог хранит только факты, отдельного поля нет) и
// рисуется шейдером по развёртке ткани в сантиметрах, без внешних картинок.
import type { Rgb } from '../avatar/loft'
import { hexToRgb, srgbToLinear } from './colors'

/** Вид рисунка ткани. */
export type PatternKind =
  'stripes' | 'check' | 'houndstooth' | 'dots' | 'rib' | 'cable' | 'floral' | 'openwork'

/**
 * Слова в названии, по которым понятен рисунок по всей ткани. Полоски «по бокам»,
 * «внизу», «на рукавах» и лампасы — отделка, а не рисунок, поэтому полоски считаются
 * рисунком только как «в полоску», «полосатый» или «с полосками» в конце названия.
 * Принт «на груди» или графический — одна картинка, а не рисунок по всей ткани.
 */
const TITLE_PATTERN: Array<[RegExp, PatternKind]> = [
  [/ажур|пойнтел|openwork|pointelle/i, 'openwork'],
  // «Гусиная лапка» — ломаная клетка; проверяется раньше обычной клетки.
  [/гусин\S*\s+лапк|houndstooth|pied.de.poule/i, 'houndstooth'],
  // «Узор косы», «с косами», «косичка»: «косой карман» и «косая молния» — не узор.
  [/узор\S*\s+кос|кос(ами|ичк)|\bcable\b/i, 'cable'],
  [/в\s+клетку|клетчат|шотландк|plaid|tartan|check/i, 'check'],
  [/в\s+горош|горошек|polka/i, 'dots'],
  [/в\s+рубчик|рубчик|\bribbed\b/i, 'rib'],
  [/цветочн|в\s+цвет(ок|очек)|floral/i, 'floral'],
  [/в\s+полоск|полосат|тельняш|с\s+полосками\s*$|striped/i, 'stripes'],
]

/** Рисунок ткани по названию товара; null — однотонная ткань. */
export function patternFor(title = ''): PatternKind | null {
  const match = TITLE_PATTERN.find(([pattern]) => pattern.test(title))
  return match ? match[1] : null
}

/**
 * Рисунок для шейдера: вид и два цвета краски как множители цвета ткани (в линейном
 * свете). Цвет вершин — это цвет ткани, уже затенённый в складках и под краями, поэтому
 * множитель сохраняет затенение и на рисунке.
 */
export interface FabricPattern {
  kind: PatternKind
  /** Основная краска рисунка: полоска, клетка, горошек, цветок. */
  inkA: Rgb
  /** Вторая краска: светлая нить клетки, серединка цветка. */
  inkB: Rgb
}

/** Относительная яркость цвета (линейные доли), 0..1. */
export function luminance(color: Rgb): number {
  return 0.2126 * color[0] + 0.7152 * color[1] + 0.0722 * color[2]
}

/** Порог яркости (линейной): светлее — рисунок тёмный, темнее — светлый. */
const LIGHT_BASE = 0.3
/** Насколько тёмная краска темнее светлой ткани и насколько светлая подмешивает белый. */
const DARK_INK = 0.15
const LIGHT_INK = 0.8
/** Насколько темнее ткани широкие полосы клетки и насколько светлее её тонкие нити. */
const CHECK_DARK = 0.3
const CHECK_LIGHT = 0.35
/** Самый большой множитель: у почти чёрной ткани белая краска — множитель в сотни раз. */
const MAX_RATIO = 250

/** Смешивает цвет с белым на долю t. */
function toWhite(color: Rgb, t: number): Rgb {
  return [
    color[0] + (1 - color[0]) * t,
    color[1] + (1 - color[1]) * t,
    color[2] + (1 - color[2]) * t,
  ]
}

/** Умножает цвет на число. */
function scale(color: Rgb, factor: number): Rgb {
  return [color[0] * factor, color[1] * factor, color[2] * factor]
}

/** Контрастная краска: на светлой ткани — тёмная того же тона, на тёмной — почти белая. */
export function contrastInk(base: Rgb): Rgb {
  return luminance(base) > LIGHT_BASE ? scale(base, DARK_INK) : toWhite(base, LIGHT_INK)
}

/**
 * Вторая нить «гусиной лапки»: на тёмной ткани — серая, а не белая, на светлой — тёмная.
 * Рисунок занимает половину площади, и с белой нитью чёрный пиджак издалека был бы светлым.
 */
const HOUNDSTOOTH_LIGHT_INK = 0.06

/** Краска «гусиной лапки» для ткани base. */
function houndstoothInk(base: Rgb): Rgb {
  return luminance(base) > LIGHT_BASE ? scale(base, DARK_INK) : toWhite(base, HOUNDSTOOTH_LIGHT_INK)
}

/** Множитель, который переводит цвет ткани base в цвет краски ink (по каналам). */
export function inkRatio(base: Rgb, ink: Rgb): Rgb {
  const ratio = (index: 0 | 1 | 2) =>
    Math.min(ink[index] / Math.max(base[index], ink[index] / MAX_RATIO, 1e-4), MAX_RATIO)
  return [ratio(0), ratio(1), ratio(2)]
}

/** Краски рисунка kind для ткани цвета colorHex (HEX товара, sRGB). */
export function fabricPattern(kind: PatternKind, colorHex: string): FabricPattern {
  const base = hexToRgb(colorHex).map(srgbToLinear) as unknown as Rgb
  const contrast = contrastInk(base)
  const [inkA, inkB]: [Rgb, Rgb] =
    kind === 'houndstooth'
      ? [houndstoothInk(base), houndstoothInk(base)]
      : kind === 'check'
        ? [scale(base, CHECK_DARK), toWhite(base, CHECK_LIGHT)]
        : kind === 'floral'
          ? [contrast, toWhite(base, CHECK_LIGHT)]
          : [contrast, contrast]
  return { kind, inkA: inkRatio(base, inkA), inkB: inkRatio(base, inkB) }
}

/** Рисунок вещи по названию и цвету товара; null — однотонная ткань. */
export function patternForGarment(title: string | undefined, colorHex: string) {
  const kind = patternFor(title)
  return kind ? fabricPattern(kind, colorHex) : null
}
