// Сохранение замены вещи в капсуле: только в текущем образе или во всех образах.
// Правила совпадают с расчётом сметы на сервере (backend/app/services/replacement_budget.py),
// поэтому цифры на карточке замены совпадают с итоговой сметой капсулы.
import type { Capsule, Estimate, Look, LookItem } from '../../types/analysis'
import type { ReplaceScope } from '../../types/lookAi'
import type { Outfit } from '../capsule/outfits'

/** ID вещей образа. */
function lookIds(items: LookItem[]): number[] {
  return items.map((item) => item.product.id)
}

/** Один и тот же набор вещей независимо от порядка. */
function sameItems(first: LookItem[], second: LookItem[]): boolean {
  const ids = new Set(lookIds(first))
  return first.length === second.length && second.every((item) => ids.has(item.product.id))
}

/** Образ, в котором старая вещь заменена новой; цена образа пересчитана. */
function swapInLook(look: Look, oldId: number, newItem: LookItem): Look {
  const items = look.items.map((item) => (item.product.id === oldId ? newItem : item))
  return { ...look, items, total_kzt: items.reduce((sum, item) => sum + item.product.price_kzt, 0) }
}

/** Смета по уникальным вещам всех образов, как на сервере (services/estimate.py). */
export function capsuleEstimate(looks: Look[], budgetKzt: number): Estimate {
  const prices = new Map<number, number>()
  for (const look of looks) {
    for (const item of look.items) prices.set(item.product.id, item.product.price_kzt)
  }
  const total = [...prices.values()].reduce((sum, price) => sum + price, 0)
  return {
    items_count: prices.size,
    total_kzt: total,
    budget_kzt: budgetKzt,
    remaining_kzt: budgetKzt - total,
    within_budget: total <= budgetKzt,
  }
}

/** Образы капсулы после замены только в текущем образе. */
function looksAfterLookOnly(capsule: Capsule, outfit: Outfit, oldId: number, newItem: LookItem) {
  const index = capsule.looks.findIndex((look) => sameItems(look.items, outfit.items))
  if (index >= 0) {
    return capsule.looks.map((look, i) => (i === index ? swapInLook(look, oldId, newItem) : look))
  }
  // Образ собран кодом из вещей капсулы: сохраняем его новым образом, чтобы замена не потерялась.
  const added: Look = {
    title: outfit.title,
    explanation: outfit.explanation,
    items: outfit.items,
    total_kzt: outfit.totalKzt,
  }
  return [...capsule.looks, swapInLook(added, oldId, newItem)]
}

/** Капсула после замены вещи; смета пересчитана, остальные поля не меняются. */
export function applyReplacement(
  capsule: Capsule,
  outfit: Outfit,
  oldId: number,
  newItem: LookItem,
  scope: ReplaceScope,
): Capsule {
  const looks =
    scope === 'everywhere'
      ? capsule.looks.map((look) => swapInLook(look, oldId, newItem))
      : looksAfterLookOnly(capsule, outfit, oldId, newItem)
  return { ...capsule, looks, estimate: capsuleEstimate(looks, capsule.estimate.budget_kzt) }
}

/** Набор вещей текущего образа после замены — для адреса новой страницы образа. */
export function itemsAfterReplacement(
  outfit: Outfit,
  oldId: number,
  newItem: LookItem,
): LookItem[] {
  return outfit.items.map((item) => (item.product.id === oldId ? newItem : item))
}
