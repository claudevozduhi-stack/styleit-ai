// Тесты пропорций анатомического тела: длина ноги по шву и ширина плеч.
import { describe, expect, it } from 'vitest'
import { testHumanModel as model } from '../../tests/humanModelFixture'
import type { Measurements } from '../../types/body'
import { fitHuman } from './humanFit'
import { PART } from './humanModel'
import { crotchHeight, shoulderWidth } from './humanProportions'
import { girthAt, trianglesOf } from './meshSlice'

const female: Measurements = {
  gender: 'female',
  heightCm: 168,
  weightKg: 60,
  chestCm: 92,
  waistCm: 72,
  hipsCm: 98,
}

/** Высота самой верхней вершины тела. */
function topOf(positions: Float32Array): number {
  let top = -Infinity
  for (let vertex = 0; vertex < model.vertexCount; vertex += 1) {
    top = Math.max(top, positions[vertex * 3 + 1] as number)
  }
  return top
}

describe('длина ноги по шву', () => {
  it('промежность встаёт на высоту мерки, рост не меняется', () => {
    for (const inseamCm of [72, 80]) {
      const fitted = fitHuman(model, { ...female, inseamCm })
      expect(crotchHeight(model, fitted.positions)).toBeCloseTo(inseamCm, 0)
      expect(topOf(fitted.positions)).toBeCloseTo(female.heightCm, 0)
    }
  })

  it('слишком короткая мерка ограничена долей роста', () => {
    const fitted = fitHuman(model, { ...female, inseamCm: 50 })
    expect(crotchHeight(model, fitted.positions)).toBeCloseTo(0.4 * female.heightCm, 0)
  })
})

describe('ширина плеч', () => {
  it('без мерки плечи совпадают с долей роста процедурного манекена', () => {
    const fitted = fitHuman(model, female)
    expect(shoulderWidth(model, fitted.positions)).toBeGreaterThan(0.2 * female.heightCm)
    expect(shoulderWidth(model, fitted.positions)).toBeLessThan(0.22 * female.heightCm)
  })

  it('ширина плеч равна мерке, а обхват груди не меняется', () => {
    for (const shouldersCm of [33, 40]) {
      const fitted = fitHuman(model, { ...female, shouldersCm })
      expect(shoulderWidth(model, fitted.positions)).toBeCloseTo(shouldersCm, 1)
      const torso = trianglesOf(fitted.positions, model.indices, model.parts, new Set([PART.torso]))
      expect(girthAt(fitted.positions, torso, fitted.zoneY.chest)).toBeCloseTo(female.chestCm, -0.3)
    }
  })
})
