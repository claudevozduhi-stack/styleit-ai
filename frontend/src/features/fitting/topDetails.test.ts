// Тесты деталей верха: у каждой вещи свои мелочи, пуговицы и молния лежат на ткани.
import { describe, expect, it } from 'vitest'
import type { SizeOption } from '../../types/analysis'
import { buildBodyModel } from '../avatar/sections'
import { buildGarment } from './garment'
import { garmentSceneData } from './scene'
import { garmentExtrasFor } from './topDetails'

const body = buildBodyModel({
  gender: 'male',
  heightCm: 178,
  weightKg: 75,
  chestCm: 98,
  waistCm: 84,
  hipsCm: 98,
})

/** Размер, свободный во всех зонах. */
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

/** Число вершин строчки и деталей вещи. */
function trimVertices(category: 'shirt' | 'hoodie' | 'jacket' | 'tshirt', title = ''): number {
  const parts = buildGarment(body, category, option, '#3a4a5a', 'product')
  return garmentSceneData(parts, category, title).trims.positions.length / 3
}

describe('garmentExtrasFor', () => {
  it('выбирает детали по категории, а пиджак узнаёт по названию', () => {
    expect(garmentExtrasFor('tshirt')).toBeUndefined()
    expect(garmentExtrasFor('shirt')).toBeDefined()
    expect(garmentExtrasFor('jacket', 'Шерстяной жакет')).not.toBe(garmentExtrasFor('jacket'))
  })
})

describe('детали верха', () => {
  it('у рубашки, худи и куртки деталей больше, чем у футболки с одними швами', () => {
    const plain = trimVertices('tshirt')
    for (const category of ['shirt', 'hoodie', 'jacket'] as const)
      expect(trimVertices(category)).toBeGreaterThan(plain)
  })

  it('пуговицы и молния не отходят от ткани', () => {
    for (const [category, title] of [
      ['shirt', ''],
      ['jacket', ''],
      ['jacket', 'Пиджак'],
    ] as const) {
      const parts = buildGarment(body, category, option, '#3a4a5a', 'product')
      const data = garmentSceneData(parts, category, title)
      const fabric: number[][] = []
      for (const mesh of data.meshes)
        for (let index = 0; index < mesh.positions.length; index += 3)
          fabric.push([
            mesh.positions[index] as number,
            mesh.positions[index + 1] as number,
            mesh.positions[index + 2] as number,
          ])
      const trims = data.trims.positions
      for (let index = 0; index < trims.length; index += 3 * 50) {
        const nearest = Math.min(
          ...fabric.map(([x, y, z]) =>
            Math.hypot(
              (trims[index] as number) - (x ?? 0),
              (trims[index + 1] as number) - (y ?? 0),
              (trims[index + 2] as number) - (z ?? 0),
            ),
          ),
        )
        expect(nearest).toBeLessThan(3)
      }
    }
  })
})
