// Тестовые данные ИИ-замены и разбора: вымышленные товары из общей фикстуры.
import { outfitCapsule } from '../../tests/fixtures'
import type { LookItem, SizeOption } from '../../types/analysis'
import type { Measurements } from '../../types/body'
import type { ReplaceResponse, ReplacementOption } from '../../types/lookAi'
import { findOutfit, type Outfit } from '../capsule/outfits'
import type { LookAiInput } from './context'

export const measurements: Measurements = {
  gender: 'female',
  heightCm: 168,
  weightKg: 60,
  chestCm: 90,
  waistCm: 72,
  hipsCm: 96,
}

const size = (label: string): SizeOption => ({
  size_label: label,
  size_order: 1,
  score: 0,
  zones: [],
})

/** Образ «футболка, джинсы и куртка» — собран кодом, среди образов стилиста его нет. */
export const comboOutfit = findOutfit(outfitCapsule, [], '1-2-4') as Outfit
/** Образ стилиста «Город»: футболка и джинсы. */
export const stylistOutfit = findOutfit(outfitCapsule, [], '1-2') as Outfit

/** Новая футболка-замена. */
export const newTshirt: LookItem = {
  ...outfitCapsule.looks[0]!.items[0]!,
  recommended_size: 'M',
  product: {
    ...outfitCapsule.looks[0]!.items[0]!.product,
    id: 7,
    title: 'Футболка оверсайз',
    price_kzt: 7990,
    color_hex: '#111111',
  },
}

export function aiInput(outfit: Outfit, overrides: Partial<LookAiInput> = {}): LookAiInput {
  return {
    measurements,
    capsule: outfitCapsule,
    params: { style: 'office', occasion: 'work' },
    colorType: null,
    outfit,
    sizes: outfit.items.map((_, index) => size(index === 0 ? 'M' : 'S')),
    ...overrides,
  }
}

export const option: ReplacementOption = {
  item: newTshirt,
  reason: 'Чёрный цвет из палитры.',
  price_diff_kzt: 3000,
  look_total_kzt: 21990,
  look_only: { total_kzt: 40000, remaining_kzt: -10000, over_budget_kzt: 10000 },
  everywhere: { total_kzt: 29000, remaining_kzt: 1000, over_budget_kzt: 0 },
}

export const replaceResponse: ReplaceResponse = {
  source: 'ai',
  replaced_product_id: 1,
  look_total_kzt: 18990,
  capsule_total_kzt: 26000,
  budget_kzt: 30000,
  options: [option],
  notice: null,
}
