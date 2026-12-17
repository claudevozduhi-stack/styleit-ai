// Длина вещи по названию товара: мини, миди и макси у юбок и платьев, укороченная футболка,
// длинная парка или пальто, бомбер до бёдер, укороченные брюки и кюлоты до середины икры. Меняет только высоту низа: запас по зонам из размерной сетки
// остаётся тем же, поэтому честность размера не страдает. Чистые функции без three.js.
import type { ClothingCategory as Category } from '../../types/catalog'
import type { Landmarks } from '../avatar/sections'
import type { GarmentSpec } from './garment'

/**
 * Длина вещи, названная в товаре; regular — обычная длина фасона. hip — куртка до бёдер
 * (бомбер на резинке). У брюк cropped — выше щиколотки, midi — до середины икры (кюлоты).
 */
export type GarmentLength = 'mini' | 'midi' | 'maxi' | 'cropped' | 'long' | 'hip' | 'regular'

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
/** Бомбер заканчивается резинкой чуть ниже линии бёдер (доля роста). */
const HIP_JACKET_BELOW_HIPS = 0.01
/** Низ укороченных брюк: доля пути от щиколотки к колену (открыта косточка). */
const CROPPED_LEG_SHARE = 0.17
/** Низ кюлот: середина икры, доля пути от колена к щиколотке. */
const CULOTTE_LEG_SHARE = 0.5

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
    if (/длинн|парк|пальто|тренч|coat|parka|trench/i.test(title)) return 'long'
    if (/укороч|кроп|crop/i.test(title)) return 'cropped'
    // Куртки и бомберы заканчиваются у бёдер; пиджак, жакет и пуховик — ниже, у шага.
    return /бомбер|bomber|куртк|ветровк|косух|анорак|джинсовк|рубашк/i.test(title)
      ? 'hip'
      : 'regular'
  }
  if (category === 'trousers' || category === 'jeans') {
    if (/кюлот|culotte/i.test(title)) return 'midi'
    return /укороч|crop|7\/8/i.test(title) ? 'cropped' : 'regular'
  }
  return 'regular'
}

/** Высота низа штанин для длины length (null — до щиколотки). */
export function legHemY(length: GarmentLength, l: Landmarks): number | null {
  if (length === 'cropped') return l.ankleY + CROPPED_LEG_SHARE * (l.kneeY - l.ankleY)
  if (length === 'midi') return l.kneeY - CULOTTE_LEG_SHARE * (l.kneeY - l.ankleY)
  return null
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
 * верх обрезается над талией; длинная куртка получает подол ниже бёдер до колена, бомбер
 * заканчивается у бёдер; у укороченных брюк и кюлот штанины выше щиколотки.
 */
export function specWithLength(spec: GarmentSpec, length: GarmentLength): GarmentSpec {
  if (length === 'regular') return spec
  // У брюк длина меняет только низ штанин; туловищная часть та же.
  if (spec.legs) return { ...spec, legBottom: (l) => legHemY(length, l) ?? l.ankleY }
  if (length === 'hip') {
    return { ...spec, torso: (l, h) => [l.hipsY - HIP_JACKET_BELOW_HIPS * h, spec.torso(l, h)[1]] }
  }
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
