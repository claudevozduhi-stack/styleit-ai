// Тесты нейтрального тела манекена: соски и рельеф паха заглажены, остальное тело не тронуто.
import { describe, expect, it } from 'vitest'
import { testHumanModel as model } from '../../tests/humanModelFixture'
import type { Measurements } from '../../types/body'
import { fitHuman } from './humanFit'
import { PART } from './humanModel'
import {
  crotchWeights,
  flattenNipple,
  nippleTips,
  smoothModestyAreas,
  vertexNeighbours,
} from './modestySmoothing'

const female: Measurements = {
  gender: 'female',
  heightCm: 168,
  weightKg: 60,
  chestCm: 90,
  waistCm: 72,
  hipsCm: 97,
}
const male: Measurements = {
  gender: 'male',
  heightCm: 182,
  weightKg: 80,
  chestCm: 100,
  waistCm: 84,
  hipsCm: 98,
}

/** Индекс ближайшей к точке вершины туловища. */
function nearestTorsoVertex(positions: Float32Array, point: number[]): number {
  let best = -1
  let bestDistance = Infinity
  for (let vertex = 0; vertex < model.vertexCount; vertex += 1) {
    if (model.parts[vertex] !== PART.torso) continue
    const distance = Math.hypot(
      (positions[vertex * 3] as number) - (point[0] as number),
      (positions[vertex * 3 + 1] as number) - (point[1] as number),
      (positions[vertex * 3 + 2] as number) - (point[2] as number),
    )
    if (distance < bestDistance) {
      bestDistance = distance
      best = vertex
    }
  }
  return best
}

describe('vertexNeighbours', () => {
  it('связывает вершины одного треугольника', () => {
    const neighbours = vertexNeighbours([0, 1, 2, 2, 1, 3], 4)
    expect(neighbours[0]?.sort()).toEqual([1, 2])
    expect(neighbours[3]?.sort()).toEqual([1, 2])
    expect(neighbours[1]?.sort()).toEqual([0, 2, 3])
  })
})

describe('nippleTips', () => {
  it('находит по одному кончику на каждой стороне груди, спереди, у уровня груди', () => {
    for (const measurements of [female, male]) {
      const fitted = fitHuman(model, measurements)
      const tips = nippleTips(model, fitted)
      expect(tips).toHaveLength(2)
      const [left, right] = tips as unknown as [number[], number[]]
      expect((left[0] as number) * (right[0] as number)).toBeLessThan(0)
      for (const tip of tips) {
        expect(Math.abs((tip[1] as number) - fitted.zoneY.chest)).toBeLessThan(8)
        expect(tip[2] as number).toBeGreaterThan(5)
      }
    }
  })
})

describe('flattenNipple', () => {
  it('убирает бугорок соска, но почти не трогает грудь вокруг', () => {
    const fitted = fitHuman(model, female)
    const [tip] = nippleTips(model, fitted) as [[number, number, number]]
    const before = fitted.positions.slice()
    const tipVertex = nearestTorsoVertex(before, tip)
    flattenNipple(model, fitted.positions, tip)
    // Кончик ушёл назад заметно, а кожа в 6 см от него — не сдвинулась.
    expect(
      (before[tipVertex * 3 + 2] as number) - (fitted.positions[tipVertex * 3 + 2] as number),
    ).toBeGreaterThan(0.3)
    for (let vertex = 0; vertex < model.vertexCount; vertex += 1) {
      const distance = Math.hypot(
        (before[vertex * 3] as number) - tip[0],
        (before[vertex * 3 + 1] as number) - tip[1],
        (before[vertex * 3 + 2] as number) - tip[2],
      )
      if (distance > 6) expect(fitted.positions[vertex * 3 + 2]).toBe(before[vertex * 3 + 2])
    }
  })
})

describe('crotchWeights', () => {
  it('сглаживает только туловище спереди у промежности', () => {
    const fitted = fitHuman(model, male)
    const weights = crotchWeights(model, fitted.positions)
    let active = 0
    weights.forEach((weight, vertex) => {
      if (weight <= 0) return
      active += 1
      expect(model.parts[vertex]).toBe(PART.torso)
      expect(Math.abs(fitted.positions[vertex * 3] as number)).toBeLessThan(13)
      expect(fitted.positions[vertex * 3 + 1] as number).toBeLessThan(fitted.zoneY.waist)
    })
    expect(active).toBeGreaterThan(20)
  })
})

describe('smoothModestyAreas', () => {
  it('не трогает голову, руки, стопы и обхваты фигуры', () => {
    for (const measurements of [female, male]) {
      const fitted = fitHuman(model, measurements)
      const before = fitted.positions.slice()
      smoothModestyAreas(model, fitted)
      let moved = 0
      for (let vertex = 0; vertex < model.vertexCount; vertex += 1) {
        const shift = Math.hypot(
          (fitted.positions[vertex * 3] as number) - (before[vertex * 3] as number),
          (fitted.positions[vertex * 3 + 1] as number) - (before[vertex * 3 + 1] as number),
          (fitted.positions[vertex * 3 + 2] as number) - (before[vertex * 3 + 2] as number),
        )
        const part = model.parts[vertex]
        if (part !== PART.torso) expect(shift).toBe(0)
        if (shift > 0) moved += 1
      }
      expect(moved).toBeGreaterThan(0)
      expect(moved).toBeLessThan(model.vertexCount * 0.05)
    }
  })
})
