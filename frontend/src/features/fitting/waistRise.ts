// Посадка пояса брюк и джинсов по названию товара. Высокая посадка сидит на талии
// (самом узком месте), обычная — ниже, у пупка, низкая — на бёдрах. Без слов о посадке
// брюки и джинсы сидят обычно: на талии пояс выглядел бы как у брюк «под грудь».
// Чистые функции без three.js.
import type { ClothingCategory as Category } from '../../types/catalog'
import type { Landmarks } from '../avatar/sections'
import type { GarmentSpec } from './garment'

/** Посадка пояса. */
export type WaistRise = 'high' | 'mid' | 'low'

/** Где пояс между талией (0) и линией бёдер (1) при обычной и низкой посадке. */
export const RISE_SHARE: Record<WaistRise, number> = { high: 0, mid: 0.35, low: 0.65 }

/** Поверх талии пояс высокой посадки выходит на столько (доля роста). */
const HIGH_RISE_ABOVE_WAIST = 0.005

/** Посадка по названию; у вещей без пояса — null. */
export function waistRiseFor(category: Category, title = ''): WaistRise | null {
  if (category !== 'trousers' && category !== 'jeans') return null
  if (/высок\S* (посадк|тали)|high[- ]?(rise|waist)|палаццо/i.test(title)) return 'high'
  if (/низк\S* посадк|low[- ]?rise/i.test(title)) return 'low'
  return 'mid'
}

/** Высота верхнего края пояса для посадки rise. */
export function waistlineY(rise: WaistRise, l: Landmarks, heightCm: number): number {
  if (rise === 'high') return l.waistY + HIGH_RISE_ABOVE_WAIST * heightCm
  return l.waistY - RISE_SHARE[rise] * (l.waistY - l.hipsY)
}

/** Крой с поясом на высоте посадки из названия; у вещей без пояса — без изменений. */
export function specWithRise(spec: GarmentSpec, category: Category, title = ''): GarmentSpec {
  const rise = waistRiseFor(category, title)
  if (!rise) return spec
  return { ...spec, torso: (l, h) => [spec.torso(l, h)[0], waistlineY(rise, l, h)] }
}
