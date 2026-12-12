// Тесты гладкой шеи: вес по полосе шеи и сглаживание без усадки.
import { describe, expect, it } from 'vitest'
import { testHumanModel as model } from '../../tests/humanModelFixture'
import { applyMorphs } from './humanModel'
import { neckBand, neckWeight, smoothNeck } from './neckSmoothing'

describe('вес сглаживания шеи', () => {
  const band = { baseY: 150, chinY: 158 }

  it('1 на середине шеи, 0 на плечах, подбородке и в стороне', () => {
    expect(neckWeight(band, 0, 152)).toBe(1)
    expect(neckWeight(band, 0, 140)).toBe(0)
    expect(neckWeight(band, 0, 160)).toBe(0)
    expect(neckWeight(band, 12, 152)).toBe(0)
  })
})

describe('сглаживание шеи', () => {
  it('меняет только шею и не сжимает её', () => {
    const positions = applyMorphs(model, { female: 1 })
    const before = positions.slice()
    smoothNeck(model, positions)
    const band = neckBand(model, before)
    let moved = 0
    let radiusBefore = 0
    let radiusAfter = 0
    for (let vertex = 0; vertex < model.vertexCount; vertex += 1) {
      const offset = vertex * 3
      const shift = Math.hypot(
        positions[offset]! - before[offset]!,
        positions[offset + 1]! - before[offset + 1]!,
        positions[offset + 2]! - before[offset + 2]!,
      )
      const weight = neckWeight(band, before[offset]!, before[offset + 1]!)
      if (weight === 0) expect(shift).toBe(0)
      if (weight === 1) {
        moved += shift > 0.01 ? 1 : 0
        radiusBefore += Math.hypot(before[offset]!, before[offset + 2]!)
        radiusAfter += Math.hypot(positions[offset]!, positions[offset + 2]!)
      }
    }
    expect(moved).toBeGreaterThan(0)
    // Таубин сохраняет объём: средний радиус шеи меняется меньше чем на 3 %.
    expect(Math.abs(radiusAfter / radiusBefore - 1)).toBeLessThan(0.03)
  })
})
