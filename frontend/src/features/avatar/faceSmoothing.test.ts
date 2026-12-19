// Тесты гладкого лица манекена: решение системы, рельеф спереди и итог на реальном теле.
import { describe, expect, it } from 'vitest'
import { testHumanModel as model } from '../../tests/humanModelFixture'
import type { Measurements } from '../../types/body'
import {
  faceFrame,
  faceWeight,
  fitRelief,
  frontRelief,
  rasterizeTriangle,
  sampleGrid,
  smoothFace,
  solveLinear,
  type ReliefGrid,
  type SmoothRelief,
} from './faceSmoothing'
import { faceDetail, sculptRelief } from './faceSculpt'
import { fitHuman } from './humanFit'
import { humanMeshData } from './humanMesh'
import { PART } from './humanModel'

const female: Measurements = {
  gender: 'female',
  heightCm: 168,
  weightKg: 60,
  chestCm: 90,
  waistCm: 70,
  hipsCm: 96,
}

/** Пустая сетка 10×10 клеток по 1 см от начала координат. */
function grid(): ReliefGrid {
  return {
    originX: 0,
    originY: 0,
    columns: 10,
    rows: 10,
    cell: 1,
    depth: new Float64Array(100).fill(-Infinity),
  }
}

/**
 * Сравнение переднего рельефа середины лица с гладким многочленом: доля точек, где они
 * совпадают до 1 мм, и наибольший выступ рельефа вперёд над многочленом (см).
 */
function compareWithSmooth(
  positions: Float32Array,
  smooth: SmoothRelief,
): { closeShare: number; protrusion: number } {
  const frame = faceFrame(model, positions)
  const relief = frontRelief(model, positions, frame)
  let close = 0
  let total = 0
  let protrusion = -Infinity
  for (let u = -0.6; u <= 0.6; u += 0.05) {
    for (let v = -1.2; v <= 0.4; v += 0.05) {
      const x = frame.middle[0] + u * frame.gap
      const y = frame.middle[1] + v * frame.gap
      const depth = sampleGrid(relief, x, y)
      if (depth === null) continue
      const difference = depth - smooth.depth(x, y)
      total += 1
      if (Math.abs(difference) < 0.1) close += 1
      protrusion = Math.max(protrusion, difference)
    }
  }
  return { closeShare: close / total, protrusion }
}

describe('решение линейной системы', () => {
  it('находит решение с перестановкой строк', () => {
    const solution = solveLinear(
      [
        [0, 2, 1],
        [1, 1, 1],
        [2, 0, 3],
      ],
      [5, 6, 13],
    )
    expect(solution[0]).toBeCloseTo(2, 9)
    expect(solution[1]).toBeCloseTo(1, 9)
    expect(solution[2]).toBeCloseTo(3, 9)
  })

  it('на вырожденной системе — ошибка, а не мусор', () => {
    expect(() =>
      solveLinear(
        [
          [1, 2],
          [2, 4],
        ],
        [1, 2],
      ),
    ).toThrow()
  })
})

describe('рельеф спереди', () => {
  it('в клетке остаётся самая передняя из глубин треугольников', () => {
    const relief = grid()
    rasterizeTriangle(relief, [
      [0, 0, 1],
      [9, 0, 1],
      [0, 9, 1],
    ])
    rasterizeTriangle(relief, [
      [0, 0, 3],
      [5, 0, 3],
      [0, 5, 3],
    ])
    expect(relief.depth[0]).toBe(3)
    expect(relief.depth[8]).toBe(1)
    expect(relief.depth[99]).toBe(-Infinity)
  })

  it('глубина между клетками — билинейно, у пустых клеток — нет значения', () => {
    const relief = grid()
    rasterizeTriangle(relief, [
      [0, 0, 2],
      [9, 0, 2],
      [0, 9, 2],
    ])
    expect(sampleGrid(relief, 1.5, 1.5)).toBeCloseTo(2, 9)
    expect(sampleGrid(relief, 8.5, 8.5)).toBeNull()
  })
})

describe('подвижность лица', () => {
  it('полная в середине лица и нулевая у ушей, на затылке и на шее', () => {
    expect(faceWeight(0, -0.5, 0.2)).toBe(1)
    expect(faceWeight(1.5, 0, 0)).toBe(0)
    expect(faceWeight(0, 0, 2)).toBe(0)
    expect(faceWeight(0, -2.5, 0)).toBe(0)
  })
})

describe('гладкое лицо на подогнанном теле', () => {
  it('мелкие черты (веки, губы, ноздри) исчезают: лицо лежит на мягком рельефе манекена', () => {
    const fitted = fitHuman(model, female)
    const frame = faceFrame(model, fitted.positions)
    const relief = frontRelief(model, fitted.positions, frame)
    const polynomial = fitRelief(relief, frame)
    const smooth = sculptRelief(polynomial, frame, faceDetail(relief, polynomial))
    const before = compareWithSmooth(fitted.positions, smooth)
    smoothFace(model, fitted.positions)
    const after = compareWithSmooth(fitted.positions, smooth)
    expect(before.closeShare).toBeLessThan(0.3)
    // Исходные черты выступают почти на сантиметр (при поднятой голове меряется по глубине).
    expect(before.protrusion).toBeGreaterThan(0.8)
    // Почти вся середина лица лежит на мягком рельефе и ничего не выступает над ней.
    // Остаются только узкие щели век и рта чуть глубже — их скрывают гладкие нормали.
    expect(after.closeShare).toBeGreaterThan(0.8)
    expect(after.protrusion).toBeLessThan(0.1)
  })

  it('уши, затылок и всё ниже головы не меняются', () => {
    const fitted = fitHuman(model, female)
    const original = fitted.positions.slice()
    const frame = faceFrame(model, fitted.positions)
    smoothFace(model, fitted.positions)
    for (let vertex = 0; vertex < model.vertexCount; vertex += 1) {
      const x = original[vertex * 3] as number
      const z = original[vertex * 3 + 2] as number
      const far = Math.abs(x - frame.middle[0]) > 1.3 * frame.gap
      const behind = z < frame.middle[2] - 2 * frame.gap
      if (model.parts[vertex] !== PART.head || far || behind) {
        expect(fitted.positions[vertex * 3 + 2]).toBe(original[vertex * 3 + 2])
      }
      expect(fitted.positions[vertex * 3]).toBe(original[vertex * 3])
      expect(fitted.positions[vertex * 3 + 1]).toBe(original[vertex * 3 + 1])
    }
  })

  it('на середине лица нормали сетки — от гладкого рельефа и смотрят вперёд, а не в стороны', () => {
    const fitted = fitHuman(model, female)
    const face = smoothFace(model, fitted.positions)
    const mesh = humanMeshData(model, fitted.positions, [1, 1, 1], null, face)
    let checked = 0
    face.weights.forEach((weight, vertex) => {
      if (weight < 1) return
      const normal = [0, 1, 2].map((axis) => mesh.normals[vertex * 3 + axis] as number)
      normal.forEach((value, axis) => {
        expect(value).toBeCloseTo(face.normals[vertex * 3 + axis] as number, 5)
      })
      expect(normal[2]).toBeGreaterThan(0.3)
      checked += 1
    })
    expect(checked).toBeGreaterThan(100)
  })
})
