// Тесты кисти витринного манекена: пальцы сомкнуты, а не расходятся веером.
import { describe, expect, it } from 'vitest'
import { testHumanModel as model } from '../../tests/humanModelFixture'
import type { Measurements } from '../../types/body'
import { fitHuman } from './humanFit'
import { PART } from './humanModel'

const people: Measurements[] = [
  { gender: 'female', heightCm: 168, weightKg: 60, chestCm: 90, waistCm: 70, hipsCm: 96 },
  { gender: 'male', heightCm: 180, weightKg: 78, chestCm: 100, waistCm: 84, hipsCm: 98 },
]

/** Наибольшее расстояние между вершинами кисти у кончиков пальцев (нижние 3 см руки). */
function fingertipSpread(positions: Float32Array): number {
  const tips: Array<[number, number, number]> = []
  let lowest = Infinity
  for (let vertex = 0; vertex < model.vertexCount; vertex += 1) {
    if (model.parts[vertex] !== PART.armPositiveX) continue
    lowest = Math.min(lowest, positions[vertex * 3 + 1] as number)
  }
  for (let vertex = 0; vertex < model.vertexCount; vertex += 1) {
    if (model.parts[vertex] !== PART.armPositiveX) continue
    const y = positions[vertex * 3 + 1] as number
    if (y > lowest + 3) continue
    tips.push([positions[vertex * 3] as number, y, positions[vertex * 3 + 2] as number])
  }
  let spread = 0
  for (const a of tips) {
    for (const b of tips) spread = Math.max(spread, Math.hypot(a[0] - b[0], a[2] - b[2]))
  }
  return spread
}

describe('кисть манекена', () => {
  for (const person of people) {
    it(`кончики пальцев сомкнуты, а не расходятся веером (${person.gender})`, () => {
      const fitted = fitHuman(model, person)
      // У кисти MakeHuman с пальцами веером размах у кончиков больше 5,5 % роста.
      expect(fingertipSpread(fitted.positions)).toBeLessThan(person.heightCm * 0.05)
    })
  }
})
