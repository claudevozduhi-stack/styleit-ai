// Тесты объёмного кармана-кенгуру: контур, форма подушки и тени, перед худи в сцене.
import { describe, expect, it } from 'vitest'
import type { SizeOption } from '../../types/analysis'
import { buildBodyModel } from '../avatar/sections'
import { buildGarment } from './garment'
import { garmentMeshes, garmentSceneData } from './scene'
import { pocketDistance, pocketShape, puffPocket } from './pocket'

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

describe('контур кармана', () => {
  it('середина кармана внутри, точки за краями — снаружи', () => {
    expect(pocketDistance([0, 15]).distance).toBeLessThan(-5)
    expect(pocketDistance([0, 3]).distance).toBeGreaterThan(0)
    expect(pocketDistance([20, 15]).distance).toBeGreaterThan(0)
    expect(pocketDistance([0, 30]).distance).toBeGreaterThan(0)
  })

  it('внутри — подушка, у входа край отстоит сильнее, чем у пришитого края', () => {
    expect(pocketShape([0, 15]).push).toBeCloseTo(0.45, 2)
    // Чуть внутри от косого входа и от низа кармана на одном расстоянии от края.
    const nearOpening = pocketShape([14 - 0.4, 18.5 - 0.15])
    const nearBottom = pocketShape([0, 7.3])
    expect(nearOpening.push).toBeGreaterThan(nearBottom.push)
  })

  it('снаружи: тень проёма у входа глубже тени у пришитого края', () => {
    const opening = pocketShape([14.4, 18.7]).shade
    const sewn = pocketShape([0, 6.7]).shade
    expect(opening).toBeLessThan(sewn)
    expect(sewn).toBeLessThan(1)
    expect(pocketShape([0, 40])).toEqual({ push: 0, shade: 1 })
  })
})

describe('перед худи', () => {
  const parts = buildGarment(body, 'hoodie', option, '#6b1f2e', 'product')

  it('карман выступает спереди и не трогает спинку', () => {
    const [plain] = garmentMeshes(parts)
    const puffed = puffPocket(plain!)
    const { rows, columns } = plain!.layout!
    let frontMoved = 0
    for (let vertex = 0; vertex < rows * columns; vertex += 1) {
      const z = plain!.positions[vertex * 3 + 2] as number
      const shift = Math.hypot(
        (puffed.positions[vertex * 3] as number) - (plain!.positions[vertex * 3] as number),
        (puffed.positions[vertex * 3 + 2] as number) - (plain!.positions[vertex * 3 + 2] as number),
      )
      if (z < 0) expect(shift).toBeLessThan(1e-6)
      else if (shift > 0.3) frontMoved += 1
    }
    expect(frontMoved).toBeGreaterThan(20)
  })

  it('в сцене у худи частая сетка туловища, у футболки — обычная', () => {
    const hoodie = garmentSceneData(parts, 'hoodie', 'Флисовое худи с карманом-кенгуру', body)
    const tshirt = garmentSceneData(
      buildGarment(body, 'tshirt', option, '#ffffff', 'product'),
      'tshirt',
      'Футболка',
      body,
    )
    expect(hoodie.meshes[0]!.layout!.columns).toBe(97)
    expect(tshirt.meshes[0]!.layout!.columns).toBe(49)
  })
})
