// Тесты черт лица манекена: размытие рельефа, выпрямление профиля и итоговый рельеф.
import { describe, expect, it } from 'vitest'
import { blurGrid, faceDetail, profileExcess, sculptRelief } from './faceSculpt'
import type { FaceFrame, ReliefGrid, SmoothRelief } from './faceSmoothing'

/** Сетка 40×40 клеток по 0,25 см вокруг начала координат, заполненная значением fill. */
function grid(fill: number): ReliefGrid {
  return {
    originX: -5,
    originY: -5,
    columns: 40,
    rows: 40,
    cell: 0.25,
    depth: new Float64Array(1600).fill(fill),
  }
}

/** Лицо с серединой между глазами в начале координат и расстоянием между глазами 6 см. */
const frame: FaceFrame = { middle: [0, 0, 0], gap: 6 }

/** Гладкий рельеф по функции глубины (наклон в тестах не нужен). */
function relief(depth: (x: number, y: number) => number): SmoothRelief {
  return { depth, slope: () => [0, 0] }
}

describe('blurGrid', () => {
  it('не меняет ровную сетку', () => {
    const blurred = blurGrid(grid(2), 1)
    blurred.depth.forEach((value) => expect(value).toBeCloseTo(2, 9))
  })

  it('размывает одиночный бугорок, сохраняя его центр самым высоким', () => {
    const source = grid(0)
    source.depth[20 * 40 + 20] = 1
    const blurred = blurGrid(source, 1)
    const center = blurred.depth[20 * 40 + 20] as number
    expect(center).toBeGreaterThan(0)
    expect(center).toBeLessThan(1)
    expect(center).toBeGreaterThan(blurred.depth[20 * 40 + 23] as number)
  })

  it('оставляет пустыми клетки вдали от данных', () => {
    const source = grid(-Infinity)
    source.depth[0] = 1
    const blurred = blurGrid(source, 0.5)
    expect(blurred.depth[0]).toBeCloseTo(1, 9)
    expect(blurred.depth[1599]).toBe(-Infinity)
  })
})

describe('profileExcess', () => {
  it('равен нулю для прямого наклонного профиля', () => {
    const straight = (_u: number, v: number) => 0.5 * v
    for (const v of [-1.2, -0.8, -0.4]) expect(profileExcess(straight, v)).toBe(0)
  })

  it('показывает выступ рта вперёд линии лоб — подбородок', () => {
    const muzzle = (_u: number, v: number) => (Math.abs(v + 0.9) < 0.3 ? 0.3 : 0)
    expect(profileExcess(muzzle, -0.9)).toBeCloseTo(0.26, 9)
    expect(profileExcess(muzzle, 0.2)).toBe(0)
  })
})

describe('sculptRelief', () => {
  it('добавляет черты к ровному рельефу и не трогает его без них', () => {
    const flat = relief(() => 3)
    const plain = sculptRelief(flat, frame, grid(0))
    expect(plain.depth(0, -5)).toBeCloseTo(3, 9)
    expect(plain.slope(0.5, 0.5)[0]).toBeCloseTo(0, 9)
    const raised = sculptRelief(flat, frame, grid(0.4))
    expect(raised.depth(1, 1)).toBeCloseTo(3.4, 9)
  })

  it('отодвигает рот назад к линии лоб — подбородок', () => {
    // Рельеф с «мордочкой»: середина лица ниже носа выступает на 2 см.
    const muzzle = relief((x, y) => (Math.abs(y / 6 + 0.9) < 0.4 ? 2 : 0) - 0.01 * x * x)
    const sculpted = sculptRelief(muzzle, frame, grid(0))
    expect(sculpted.depth(0, -0.9 * 6)).toBeLessThan(1)
    // На лбу и сбоку, за скулами, рельеф прежний.
    expect(sculpted.depth(0, 0.6 * 6)).toBeCloseTo(muzzle.depth(0, 0.6 * 6), 9)
    expect(sculpted.depth(9, -0.9 * 6)).toBeCloseTo(muzzle.depth(9, -0.9 * 6), 1)
  })
})

describe('faceDetail', () => {
  it('возвращает разницу между исходным рельефом и многочленом', () => {
    const detail = faceDetail(
      grid(1.5),
      relief(() => 1),
    )
    expect(sampleCenter(detail)).toBeCloseTo(0.5, 9)
  })
})

/** Значение в середине сетки. */
function sampleCenter(source: ReliefGrid): number {
  return source.depth[20 * 40 + 20] as number
}
