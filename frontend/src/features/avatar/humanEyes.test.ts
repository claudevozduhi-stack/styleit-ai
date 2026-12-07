// Тесты глаз: стоят на лице, на уровне глаз, смотрят вперёд и анатомического размера.
import { describe, expect, it } from 'vitest'
import { testHumanModel as model } from '../../tests/humanModelFixture'
import type { Measurements } from '../../types/body'
import { eyePlacements } from './humanEyes'
import { fitHuman } from './humanFit'

const people: Measurements[] = [
  { gender: 'female', heightCm: 165, weightKg: 58, chestCm: 88, waistCm: 68, hipsCm: 95 },
  { gender: 'male', heightCm: 184, weightKg: 82, chestCm: 102, waistCm: 86, hipsCm: 100 },
]

describe('глаза', () => {
  for (const person of people) {
    it(`два глаза на уровне глаз, по бокам от середины лица (${person.gender})`, () => {
      const fitted = fitHuman(model, person)
      const [left, right] = eyePlacements(model, fitted.positions)
      if (!left || !right) throw new Error('Нет глаз')
      for (const eye of [left, right]) {
        // Глаза — примерно на 93 % роста, как у взрослого человека.
        expect(eye.center[1] / fitted.heightCm).toBeGreaterThan(0.9)
        expect(eye.center[1] / fitted.heightCm).toBeLessThan(0.96)
        // Взгляд вперёд (+z), почти без наклона.
        expect(eye.gaze[2]).toBeGreaterThan(0.9)
        expect(Math.hypot(...eye.gaze)).toBeCloseTo(1, 5)
        // Шар по вспомогательной сфере глаза MakeHuman (2,6–3,2 см): ровно заполняет
        // глазницу, поэтому за веками нет щели.
        expect(eye.radius * 2).toBeGreaterThan(2.6)
        expect(eye.radius * 2).toBeLessThan(3.2)
      }
      expect(Math.sign(left.center[0])).toBe(-Math.sign(right.center[0]))
      // Между центрами глаз 5,5–7 см.
      expect(Math.abs(left.center[0] - right.center[0])).toBeGreaterThan(5.5)
      expect(Math.abs(left.center[0] - right.center[0])).toBeLessThan(7)
    })
  }
})
