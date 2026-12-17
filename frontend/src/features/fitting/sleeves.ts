// Длина рукава по названию товара: лонгслив — футболка с длинным рукавом, майка — без
// рукавов (на широких лямках), джемпер «с короткими рукавами» — рукав до середины плеча.
// Меняет только низ рукава (или убирает рукава): запас по зонам из размерной сетки тот же.
// Чистые функции без three.js.
import type { ClothingCategory as Category } from '../../types/catalog'
import type { GarmentSpec } from './garment'

/** Рукав, названный в товаре. */
export type SleeveLength = 'none' | 'short' | 'long'

/** Длинный рукав доходит чуть ниже запястья (как у рубашки). */
const LONG_SLEEVE_ABOVE_WRIST_CM = 1
/** Короткий рукав заканчивается ниже подмышки на эту долю роста (как у футболки). */
const SHORT_SLEEVE_BELOW_ARMPIT = 0.06

/** Категории верха, у которых рукав бывает назван в товаре. */
const SLEEVED: ReadonlySet<Category> = new Set(['tshirt', 'shirt', 'hoodie'])

/** Длина рукава по категории и названию; null — рукав фасона без изменений. */
export function sleeveLengthFor(category: Category, title = ''): SleeveLength | null {
  if (!SLEEVED.has(category)) return null
  // «Майка» и «топ без рукавов»: проймы открыты, верх держится на лямках.
  if (/майк|без\s+рукав|tank\s*top|sleeveless/i.test(title)) return 'none'
  if (/лонгслив|длинн\S*\s+рукав|long\s*sleeve/i.test(title)) return 'long'
  if (/коротк\S*\s+рукав|short\s*sleeve/i.test(title)) return 'short'
  return null
}

/**
 * Крой с рукавом из названия. Без рукавов верх заканчивается у плеч, как платье: выше
 * идут лямки (straps.ts), иначе туловищная труба закрывала бы плечи вместе с проймами.
 */
export function specWithSleeves(spec: GarmentSpec, length: SleeveLength | null): GarmentSpec {
  switch (length) {
    case 'none':
      return {
        ...spec,
        sleeveBottom: null,
        torso: (l, h) => [spec.torso(l, h)[0], l.shoulderY],
      }
    case 'long':
      return { ...spec, sleeveBottom: (l) => l.wristY + LONG_SLEEVE_ABOVE_WRIST_CM }
    case 'short':
      return { ...spec, sleeveBottom: (l, h) => l.armpitY - SHORT_SLEEVE_BELOW_ARMPIT * h }
    default:
      return spec
  }
}
