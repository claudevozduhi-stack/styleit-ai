// Тесты пояса: какие вещи с поясом, ткань стянута на талии, пояс с пряжкой — на талии.
import { describe, expect, it } from 'vitest'
import { testHumanModel as model } from '../../tests/humanModelFixture'
import type { SizeOption } from '../../types/analysis'
import { fitHuman } from '../avatar/humanFit'
import { humanBodyModel } from '../avatar/humanSections'
import type { LoftRing } from '../avatar/loft'
import { beltEase, beltRow, cinchWeight, isBelted, BELT_EASE_CM } from './belt'
import { ringCenter } from './bodyClearance'
import { ZIP_METAL } from './closureDetails'
import { buildGarment } from './garment'
import { garmentSceneData } from './scene'

const body = humanBodyModel(
  model,
  fitHuman(model, {
    gender: 'female',
    heightCm: 168,
    weightKg: 58,
    chestCm: 88,
    waistCm: 68,
    hipsCm: 94,
  }),
)
const waistY = body.landmarks.waistY

const option: SizeOption = {
  size_label: 'S',
  size_order: 3,
  score: 0,
  zones: [
    { zone: 'chest', body_cm: 88, size_min_cm: 86, size_max_cm: 86, excess_cm: 0, fit: 'good' },
    { zone: 'waist', body_cm: 68, size_min_cm: 66, size_max_cm: 66, excess_cm: 0, fit: 'good' },
  ],
}

/** Средний радиус кольца туловища, ближайшего к высоте y. */
function radiusNear(rings: LoftRing[], y: number): number {
  const ring = rings.reduce((best, each) =>
    Math.abs(each.y - y) < Math.abs(best.y - y) ? each : best,
  )
  const radii = ring.radii ?? [ring.a]
  return radii.reduce((sum, radius) => sum + radius, 0) / radii.length
}

describe('вещи с поясом', () => {
  it('пояс — у тренча, пальто и платья, но не у брюк на резинке', () => {
    expect(isBelted('jacket', 'Тренч с воротником-стойкой и поясом')).toBe(true)
    expect(isBelted('jacket', 'Шерстяное пальто с поясом')).toBe(true)
    expect(isBelted('dress', 'Платье с завязкой и поясом')).toBe(true)
    expect(isBelted('trousers', 'Прямые брюки с эластичным поясом')).toBe(false)
    expect(isBelted('jacket', 'Двубортное пальто из шерсти')).toBe(false)
  })

  it('стяжка сильнее всего на талии и сходит на нет вдали', () => {
    expect(cinchWeight(waistY, waistY)).toBe(1)
    expect(cinchWeight(waistY + 20, waistY)).toBeLessThan(0.01)
    expect(beltEase(9, waistY, waistY)).toBeCloseTo(BELT_EASE_CM, 6)
    expect(beltEase(9, waistY - 30, waistY)).toBeCloseTo(9, 3)
    // Тесная вещь не становится свободнее под поясом.
    expect(beltEase(2, waistY, waistY)).toBe(2)
  })

  it('пальто с поясом уже на талии, чем без пояса, а у бёдер такое же', () => {
    const plain = buildGarment(body, 'jacket', option, '#f2efe6', 'product', 'Шерстяное пальто')
    const belted = buildGarment(
      body,
      'jacket',
      option,
      '#f2efe6',
      'product',
      'Шерстяное пальто с поясом',
    )
    expect(belted[0]!.beltY).toBe(waistY)
    expect(plain[0]!.beltY).toBeUndefined()
    expect(radiusNear(belted[0]!.rings, waistY)).toBeLessThan(
      radiusNear(plain[0]!.rings, waistY) - 0.5,
    )
    const hipsY = body.landmarks.hipsY - 10
    expect(radiusNear(belted[0]!.rings, hipsY)).toBeCloseTo(radiusNear(plain[0]!.rings, hipsY), 0)
  })

  it('пояс с металлической пряжкой лежит на линии талии', () => {
    const title = 'Тренч с воротником-стойкой и поясом'
    const parts = buildGarment(body, 'jacket', option, '#8a7a62', 'product', title)
    const data = garmentSceneData(parts, 'jacket', title, body)
    const mesh = data.meshes[0]!
    const row = beltRow(mesh, waistY)
    expect(row).not.toBeNull()
    expect(
      Math.abs(ringCenter(mesh.positions, row!, mesh.layout!.columns)[1] - waistY),
    ).toBeLessThan(2)
    const { colors, positions } = data.trims
    const buckleHeights: number[] = []
    for (let index = 0; index < colors.length; index += 3) {
      if (Math.abs((colors[index] as number) - ZIP_METAL[0]) < 1e-6)
        buckleHeights.push(positions[index + 1] as number)
    }
    expect(buckleHeights.length).toBeGreaterThan(0)
    for (const y of buckleHeights) expect(Math.abs(y - waistY)).toBeLessThan(5)
  })
})
