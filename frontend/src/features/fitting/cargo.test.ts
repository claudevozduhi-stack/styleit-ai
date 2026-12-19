// Тесты брюк-карго: свободный крой и карманы на штанинах.
import { describe, expect, it } from 'vitest'
import type { SizeOption } from '../../types/analysis'
import { buildBodyModel } from '../avatar/sections'
import { isCargo } from './cargo'
import { buildGarment } from './garment'
import { cutGirthAt, legCutFor } from './legCut'
import { garmentSceneData } from './scene'

const body = buildBodyModel({
  gender: 'male',
  heightCm: 180,
  weightKg: 76,
  chestCm: 98,
  waistCm: 82,
  hipsCm: 96,
})

const option: SizeOption = {
  size_label: 'M',
  size_order: 2,
  score: 0,
  zones: (['waist', 'hips'] as const).map((zone) => ({
    zone,
    body_cm: zone === 'waist' ? 82 : 96,
    size_min_cm: zone === 'waist' ? 82 : 98,
    size_max_cm: zone === 'waist' ? 86 : 102,
    excess_cm: 0,
    fit: 'good' as const,
  })),
}

/** Сколько вершин строчки у штанин брюк с названием title. */
function legTrimCount(title: string): number {
  const parts = buildGarment(body, 'trousers', option, '#d6d6d2', 'product', title)
  return garmentSceneData(parts, 'trousers', title).trims.positions.length
}

describe('брюки-карго', () => {
  it('узнаются по названию', () => {
    expect(isCargo('trousers', 'Хлопковые брюки-карго стандартного кроя')).toBe(true)
    expect(isCargo('trousers', 'Брюки-карго relaxed fit')).toBe(true)
    expect(isCargo('trousers', 'Хлопковые брюки-чинос')).toBe(false)
    expect(isCargo('hoodie', 'Худи карго')).toBe(false)
  })

  it('крой свободнее прямого, но уже широкого', () => {
    expect(legCutFor('trousers', 'Хлопковые брюки-карго стандартного кроя')).toBe('relaxed')
    expect(legCutFor('trousers', 'Брюки-карго relaxed fit')).toBe('relaxed')
    // Карго-джоггеры с манжетами остаются зауженными книзу.
    expect(legCutFor('trousers', 'Брюки-карго с манжетами')).toBe('tapered')
    const reference = { thighY: 80, thighGirth: 56, kneeY: 50, ankleY: 8 }
    for (const y of [70, 50, 20]) {
      expect(cutGirthAt('relaxed', reference, y)).toBeGreaterThan(
        cutGirthAt('straight', reference, y),
      )
      expect(cutGirthAt('relaxed', reference, y)).toBeLessThan(cutGirthAt('wide', reference, y))
    }
  })

  it('на штанинах — накладные карманы с клапаном', () => {
    expect(legTrimCount('Хлопковые брюки-карго стандартного кроя')).toBeGreaterThan(
      legTrimCount('Хлопковые брюки стандартного кроя'),
    )
  })
})
