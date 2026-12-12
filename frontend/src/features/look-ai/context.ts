// Сборка запросов ИИ-замены и разбора из сохранённых данных браузера.
// В запрос попадают только мерки, значения из списков, HEX-цвета и ID вещей.
import { toApiMeasurements } from '../../api/client'
import type { Capsule, ColorAnalysis, SizeOption } from '../../types/analysis'
import type { Measurements } from '../../types/body'
import type { Style } from '../../types/catalog'
import type {
  CapsuleParams,
  LookContextRequest,
  ReplaceRequest,
  ReplaceWish,
  ReviewRequest,
} from '../../types/lookAi'
import type { Outfit } from '../capsule/outfits'

/** Всё, что нужно для запросов страницы образа. */
export interface LookAiInput {
  measurements: Measurements
  capsule: Capsule
  params: CapsuleParams | null
  colorType: ColorAnalysis | null
  outfit: Outfit
  /** Выбранный на странице размер каждой вещи, в порядке outfit.items. */
  sizes: SizeOption[]
}

/**
 * Стиль, с которым собрана капсула. У капсул, собранных до появления ИИ-замены, стиль не
 * сохранён: берём самый частый стиль вещей образа.
 */
export function capsuleStyle(params: CapsuleParams | null, outfit: Outfit): Style {
  if (params) return params.style
  const counts = new Map<Style, number>()
  for (const item of outfit.items) {
    for (const style of item.product.style_tags) counts.set(style, (counts.get(style) ?? 0) + 1)
  }
  const [best] = [...counts.entries()].sort((first, second) => second[1] - first[1])
  return best?.[0] ?? 'casual'
}

/** Общая часть запросов: мерки, стиль, повод, бюджет, палитра и вещи с размерами. */
export function lookContext(input: LookAiInput): LookContextRequest {
  return {
    measurements: toApiMeasurements(input.measurements),
    style: capsuleStyle(input.params, input.outfit),
    occasion: input.params?.occasion ?? 'everyday',
    budget_kzt: input.capsule.estimate.budget_kzt,
    palette_hex: input.colorType?.palette_hex ?? [],
    items: input.outfit.items.map((item, index) => ({
      product_id: item.product.id,
      size_label: input.sizes[index]?.size_label ?? item.recommended_size,
    })),
  }
}

/** Запрос замены вещи с пожеланием из списка. */
export function replaceRequest(
  input: LookAiInput,
  productId: number,
  wish: ReplaceWish,
): ReplaceRequest {
  return {
    ...lookContext(input),
    replace_product_id: productId,
    wish,
    capsule_looks: input.capsule.looks.map((look) => look.items.map((item) => item.product.id)),
  }
}

/** Запрос разбора образа. */
export function reviewRequest(input: LookAiInput): ReviewRequest {
  return { ...lookContext(input), color_season: input.colorType?.season ?? null }
}
