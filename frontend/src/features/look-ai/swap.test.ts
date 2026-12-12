import { describe, expect, it } from 'vitest'
import { outfitCapsule } from '../../tests/fixtures'
import { applyReplacement, capsuleEstimate, itemsAfterReplacement } from './swap'
import { comboOutfit, newTshirt, stylistOutfit } from './testData'

const ids = (capsule: typeof outfitCapsule) =>
  capsule.looks.map((look) => look.items.map((item) => item.product.id))

describe('applyReplacement', () => {
  it('во всей капсуле меняет вещь во всех образах и пересчитывает смету', () => {
    const result = applyReplacement(outfitCapsule, stylistOutfit, 1, newTshirt, 'everywhere')
    expect(ids(result)).toEqual([
      [7, 2],
      [3, 7, 4],
    ])
    // Джинсы 7000, юбка 8000, куртка 9000, новая футболка 7990.
    expect(result.estimate.total_kzt).toBe(7990 + 7000 + 8000 + 9000)
    expect(result.estimate.items_count).toBe(4)
    expect(result.looks[0]!.total_kzt).toBe(7990 + 7000)
    expect(result.estimate.budget_kzt).toBe(30000)
    expect(result.estimate.within_budget).toBe(false)
  })

  it('только в образе стилиста меняет этот образ, старая вещь остаётся в другом', () => {
    const result = applyReplacement(outfitCapsule, stylistOutfit, 1, newTshirt, 'look_only')
    expect(ids(result)).toEqual([
      [7, 2],
      [3, 1, 4],
    ])
    expect(result.estimate.items_count).toBe(5)
    expect(result.looks[0]!.title).toBe('Город')
  })

  it('образ, собранный кодом, сохраняется новым образом капсулы', () => {
    const result = applyReplacement(outfitCapsule, comboOutfit, 1, newTshirt, 'look_only')
    expect(result.looks).toHaveLength(3)
    expect(result.looks[2]!.title).toBe(comboOutfit.title)
    expect(result.looks[2]!.items.map((item) => item.product.id).sort()).toEqual([2, 4, 7])
    // Исходная капсула не меняется.
    expect(outfitCapsule.looks).toHaveLength(2)
  })

  it('набор вещей после замены даёт адрес нового образа', () => {
    const items = itemsAfterReplacement(comboOutfit, 1, newTshirt)
    expect(items.map((item) => item.product.id).sort()).toEqual([2, 4, 7])
  })

  it('смета считает повторяющуюся вещь один раз', () => {
    expect(capsuleEstimate(outfitCapsule.looks, 20000)).toMatchObject({
      items_count: 4,
      total_kzt: 4990 + 7000 + 8000 + 9000,
      remaining_kzt: 20000 - 28990,
      within_budget: false,
    })
  })
})
