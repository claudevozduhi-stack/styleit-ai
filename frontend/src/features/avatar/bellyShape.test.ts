// Тесты плоского живота: выступ над прямой, заполнение пропусков и итог на реальном теле.
import { describe, expect, it } from 'vitest'
import { testHumanModel as model } from '../../tests/humanModelFixture'
import type { Measurements } from '../../types/body'
import { bellyExcess, fillGaps } from './bellyShape'
import { fitHuman } from './humanFit'
import { PART } from './humanModel'

/** Передний край туловища по центру тела на высоте y (±0,6 см). */
function frontAt(positions: Float32Array, y: number): number {
  let front = -Infinity
  for (let vertex = 0; vertex < model.vertexCount; vertex += 1) {
    if (model.parts[vertex] !== PART.torso) continue
    if (Math.abs((positions[vertex * 3 + 1] as number) - y) > 0.6) continue
    if (Math.abs(positions[vertex * 3] as number) > 6) continue
    front = Math.max(front, positions[vertex * 3 + 2] as number)
  }
  return front
}

describe('выступ живота', () => {
  it('нулевой на прямой и на концах полосы', () => {
    expect(bellyExcess([10, 11, 12, 13], 0)).toEqual([0, 0, 0, 0])
  })

  it('равен выходу за прямую минус допуск', () => {
    const excess = bellyExcess([10, 13, 12, 13], 0.5)
    expect(excess[0]).toBe(0)
    expect(excess[1]).toBeCloseTo(13 - 11 - 0.5)
    expect(excess[2]).toBeCloseTo(0)
    expect(excess[3]).toBe(0)
  })

  it('впадина не выдвигается вперёд', () => {
    expect(bellyExcess([10, 8, 10], 0)).toEqual([0, 0, 0])
  })
})

describe('заполнение пропусков профиля', () => {
  it('интерполирует внутри и продлевает края', () => {
    expect(fillGaps([-Infinity, 2, -Infinity, 4, -Infinity])).toEqual([2, 2, 3, 4, 4])
  })

  it('оставляет пустой профиль как есть', () => {
    expect(fillGaps([-Infinity, -Infinity])).toEqual([-Infinity, -Infinity])
  })
})

describe('живот на подогнанном теле', () => {
  const heavy: Measurements = {
    gender: 'male',
    heightCm: 178,
    weightKg: 98,
    chestCm: 112,
    waistCm: 104,
    hipsCm: 108,
  }

  it('не выступает вперёд дальше прямой от лобка до грудины', () => {
    const fitted = fitHuman(model, heavy)
    const low = 0.52 * heavy.heightCm
    const high = 0.71 * heavy.heightCm
    const start = frontAt(fitted.positions, low)
    const end = frontAt(fitted.positions, high)
    for (let share = 0.2; share <= 0.8; share += 0.2) {
      const y = low + (high - low) * share
      const line = start + (end - start) * share
      // Последний проход масштаба чуть раздувает сечение, поэтому запас 1 см.
      expect(frontAt(fitted.positions, y)).toBeLessThan(line + 1)
    }
  })
})
