// Тесты джинсовой куртки: кокетки, рельефы, пояс и медная строчка поверх общих деталей.
import { describe, expect, it } from 'vitest'
import type { SizeOption } from '../../types/analysis'
import { buildBodyModel } from '../avatar/sections'
import { ZIP_METAL } from './closureDetails'
import { buildGarment } from './garment'
import { garmentSceneData } from './scene'
import { DENIM_THREAD } from './seams'
import { isDenimJacket } from './titleDetails'

const body = buildBodyModel({
  gender: 'male',
  heightCm: 178,
  weightKg: 75,
  chestCm: 98,
  waistCm: 84,
  hipsCm: 98,
})

const option: SizeOption = {
  size_label: 'M',
  size_order: 2,
  score: 0,
  zones: (['chest', 'waist', 'hips'] as const).map((zone) => ({
    zone,
    body_cm: 98,
    size_min_cm: 100,
    size_max_cm: 106,
    excess_cm: 0,
    fit: 'good' as const,
  })),
}

/** Сколько вершин строчки и деталей вещи окрашено в цвет color. */
function countColor(title: string, color: readonly [number, number, number]): number {
  const parts = buildGarment(body, 'jacket', option, '#3b5c8f', 'product', title)
  const colors = garmentSceneData(parts, 'jacket', title, body).trims.colors
  let count = 0
  for (let index = 0; index < colors.length; index += 3) {
    const same = [0, 1, 2].every(
      (channel) => Math.abs((colors[index + channel] as number) - color[channel]!) < 1e-6,
    )
    if (same) count += 1
  }
  return count
}

describe('джинсовая куртка', () => {
  it('узнаётся по названию, кроме бомбера и куртки на молнии', () => {
    expect(isDenimJacket('jacket', 'Джинсовая куртка с карманами')).toBe(true)
    expect(isDenimJacket('jacket', 'Джинсовый бомбер')).toBe(false)
    expect(isDenimJacket('jacket', 'Джинсовая куртка на молнии')).toBe(false)
    expect(isDenimJacket('shirt', 'Джинсовая рубашка с карманами')).toBe(false)
  })

  it('прострочена медной ниткой и застёгнута на металлические пуговицы', () => {
    expect(countColor('Джинсовая куртка из хлопка', DENIM_THREAD)).toBeGreaterThan(500)
    expect(countColor('Джинсовая куртка из хлопка', ZIP_METAL)).toBeGreaterThan(0)
    // Куртка из другой ткани без джинсовых деталей — без медной нитки.
    expect(countColor('Хлопковая куртка', DENIM_THREAD)).toBe(0)
  })
})
