// Длина вещи по названию товара: мини, миди и макси у юбок и платьев, укороченная футболка,
// длинная парка или пальто. Меняет только высоту низа: запас по зонам из размерной сетки
// остаётся тем же, поэтому честность размера не страдает. Чистые функции без three.js.
import type { Category } from '../../types/catalog'
import type { Landmarks } from '../avatar/sections'
import type { GarmentSpec } from './garment'

/** Длина вещи, названная в товаре; regular — обычная длина фасона. */
export type GarmentLength = 'mini' | 'midi' | 'maxi' | 'cropped' | 'long' | 'regular'

/** Категории с подолом юбки. */
const SKIRTED: ReadonlySet<Category> = new Set(['skirt', 'dress'])

/** Зазор между подолом макси и полом (над щиколоткой), см. */
const MAXI_ABOVE_ANKLE_CM = 4
/** Укороченный верх заканчивается чуть выше талии (доля роста). */
const CROP_ABOVE_WAIST = 0.015
/** Клёш длинной куртки: низ немного шире бёдер, чтобы при шаге не обтягивать ноги. */
const LONG_COAT_FLARE = 0.08
/** Длинная куртка доходит до этой доли пути от колена к шагу (0 — колено). */
const LONG_COAT_KNEE_SHARE = 0.2

/** Длина по категории и названию. Сначала проверяются более конкретные слова. */
export function garmentLengthFor(category: Category, title = ''): GarmentLength {
  if (SKIRTED.has(category)) {
    if (/макси|в пол|maxi|длинн/i.test(title)) return 'maxi'
    if (/миди|midi/i.test(title)) return 'midi'
    if (/мини|коротк|mini/i.test(title)) return 'mini'
    return 'regular'
  }
  if (category === 'tshirt' || category === 'shirt' || category === 'hoodie') {
    return /укороч|кроп|crop/i.test(title) ? 'cropped' : 'regular'
  }
  if (category === 'jacket') {
    return /длинн|парк|пальто|тренч|coat|parka/i.test(title) ? 'long' : 'regular'
  }
  return 'regular'
}

/** Высота подола юбки или платья для длины length (null — длина фасона по умолчанию). */
export function skirtHemY(length: GarmentLength, l: Landmarks): number | null {
  switch (length) {
    case 'mini':
      // Середина бедра.
      return l.crotchY - 0.4 * (l.crotchY - l.kneeY)
    case 'midi':
      // Середина икры.
      return l.kneeY - 0.45 * (l.kneeY - l.ankleY)
    case 'maxi':
      return l.ankleY + MAXI_ABOVE_ANKLE_CM
    default:
      return null
  }
}

/**
 * Крой вещи с учётом длины из названия. Юбка и платье меняют высоту подола; укороченный
 * верх обрезается над талией; длинная куртка получает подол ниже бёдер до колена.
 */
export function specWithLength(spec: GarmentSpec, length: GarmentLength): GarmentSpec {
  if (length === 'regular') return spec
  if (length === 'cropped') {
    return {
      ...spec,
      torso: (l, h) => [l.waistY + CROP_ABOVE_WAIST * h, spec.torso(l, h)[1]],
    }
  }
  if (length === 'long') {
    return {
      ...spec,
      // Верх до бёдер, ниже — свободный подол, как у юбки: ноги не торчат сквозь полы.
      torso: (l, h) => [l.hipsY, spec.torso(l, h)[1]],
      hem: {
        y: (l) => l.kneeY + LONG_COAT_KNEE_SHARE * (l.crotchY - l.kneeY),
        flare: LONG_COAT_FLARE,
      },
    }
  }
  const hem = spec.hem
  if (!hem) return spec
  return { ...spec, hem: { ...hem, y: (l, h) => skirtHemY(length, l) ?? hem.y(l, h) } }
}
