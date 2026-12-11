// Тесты сетки обуви: ось стопы, сечения, оболочка вокруг стопы и голенище у ботинок.
import { describe, expect, it } from 'vitest'
import { PART } from '../avatar/humanModel'
import { buildBodyModel, type BodyModel, type BodySurface } from '../avatar/sections'
import { footwearFor } from './footwear'
import { TOE_BOX_SHARE, footAxis, footStations, footVertices } from './footShape'
import { endRounding, shoeMeshes, shellMesh } from './shoeMesh'

type Vec3 = [number, number, number]

const ANKLE_Y = 8

/**
 * Простая «стопа»: клин 25×9 см, к пальцам ниже и уже, повёрнут на angle (рад) от оси z,
 * над пяткой — столбик голени до 30 см.
 */
function footPoints(centerX: number, angle: number): Vec3[] {
  const points: Vec3[] = []
  for (let along = -5; along <= 20; along += 1) {
    const t = (along + 5) / 25
    const halfWidth = 3.5 + 1 * Math.sin(Math.PI * t)
    const height = 7 - 4 * t
    for (let side = -halfWidth; side <= halfWidth; side += 0.5) {
      for (let y = 0; y <= height; y += 1) {
        const x = centerX + side * Math.cos(angle) + along * Math.sin(angle)
        const z = along * Math.cos(angle) - side * Math.sin(angle)
        points.push([x, y, z])
      }
    }
  }
  for (let y = 0; y <= 30; y += 1) {
    for (let k = 0; k < 16; k += 1) {
      const angleAround = (2 * Math.PI * k) / 16
      points.push([centerX + 3.2 * Math.cos(angleAround), y, -2 + 3.2 * Math.sin(angleAround)])
    }
  }
  return points
}

/** Тело с синтетическими стопами вместо скана MakeHuman. */
function bodyWithFeet(): BodyModel {
  const body = buildBodyModel({
    gender: 'female',
    heightCm: 168,
    weightKg: 60,
    chestCm: 90,
    waistCm: 70,
    hipsCm: 96,
  })
  const right = footPoints(10, 0.15)
  const left = footPoints(-10, -0.15)
  const all = [...right, ...left]
  const surface: BodySurface = {
    positions: new Float32Array(all.flat()),
    parts: new Uint8Array([
      ...right.map(() => PART.legPositiveX),
      ...left.map(() => PART.legNegativeX),
    ]),
    count: all.length,
  }
  return { ...body, landmarks: { ...body.landmarks, ankleY: ANKLE_Y }, surface }
}

/** Границы точек сетки по осям. */
function bounds(positions: Float32Array): { min: Vec3; max: Vec3 } {
  const min: Vec3 = [Infinity, Infinity, Infinity]
  const max: Vec3 = [-Infinity, -Infinity, -Infinity]
  for (let index = 0; index < positions.length; index += 3) {
    for (let axis = 0; axis < 3; axis += 1) {
      min[axis] = Math.min(min[axis] as number, positions[index + axis] as number)
      max[axis] = Math.max(max[axis] as number, positions[index + axis] as number)
    }
  }
  return { min, max }
}

describe('стопа', () => {
  it('ось стопы смотрит вперёд и учитывает разворот носка', () => {
    const body = bodyWithFeet()
    const points = footVertices(body.surface as BodySurface, PART.legPositiveX, ANKLE_Y * 0.5)
    const axis = footAxis(points)
    expect(axis.forwardZ).toBeGreaterThan(0.95)
    expect(axis.forwardX).toBeCloseTo(Math.sin(0.15), 1)
  })

  it('сечения идут от пятки к носку с запасом, носок не уже доли ширины по косточкам', () => {
    const body = bodyWithFeet()
    const points = footVertices(body.surface as BodySurface, PART.legPositiveX, ANKLE_Y)
    const stations = footStations(points, footAxis(points))
    const length = (stations[stations.length - 1]?.along ?? 0) - (stations[0]?.along ?? 0)
    expect(length).toBeGreaterThan(25)
    const widths = stations.map((station) => station.right - station.left)
    const widest = Math.max(...widths)
    const ball = widths.indexOf(widest)
    widths
      .slice(ball)
      .forEach((width) => expect(width).toBeGreaterThanOrEqual(widest * TOE_BOX_SHARE - 1e-6))
  })

  it('носок и пятка скругляются, середина стопы — нет', () => {
    expect(endRounding(10, 0, 20)).toBe(1)
    expect(endRounding(19.9, 0, 20)).toBeLessThan(0.5)
    expect(endRounding(0.1, 0, 20)).toBeLessThan(0.6)
    expect(endRounding(20, 0, 20)).toBeGreaterThan(0)
  })
})

describe('сетка обуви', () => {
  it('у кед верх закрывает стопу, подошва шире верха и стоит на полу', () => {
    const body = bodyWithFeet()
    const spec = footwearFor([{ category: 'jeans', title: 'Джинсы', colorHex: '#334466' }], 'male')
    const pair = shoeMeshes(body, spec)
    expect(pair).toHaveLength(2)
    const shoe = pair[0]
    if (!shoe) throw new Error('нет обуви')
    expect(shoe.upper).toHaveLength(1)
    const upper = bounds(shoe.upper[0]?.positions ?? new Float32Array())
    const sole = bounds(shoe.sole.positions)
    expect(sole.min[1]).toBeLessThanOrEqual(0)
    expect(sole.max[1]).toBeCloseTo(spec.soleCm, 5)
    // Стопа справа (x около 10) длиной 25 см помещается в обувь с запасом носка.
    expect(upper.max[2] - upper.min[2]).toBeGreaterThan(25)
    expect(sole.max[0] - sole.min[0]).toBeGreaterThan(upper.max[0] - upper.min[0])
    expect(upper.max[1]).toBeLessThanOrEqual(ANKLE_Y * spec.upperShare + 1)
  })

  it('у ботинок есть голенище выше щиколотки', () => {
    const body = bodyWithFeet()
    const spec = footwearFor(
      [{ category: 'jacket', title: 'Пуховик', colorHex: '#111111' }],
      'female',
    )
    const shoe = shoeMeshes(body, spec)[1]
    expect(shoe?.upper).toHaveLength(2)
    const shaft = bounds(shoe?.upper[1]?.positions ?? new Float32Array())
    expect(shaft.max[1]).toBeGreaterThan(ANKLE_Y + spec.shaftCm - 2)
    // Голенище шире голени (радиус 3,2 см) на зазор.
    expect(shaft.max[0] - shaft.min[0]).toBeGreaterThan(6.4)
  })

  it('без скана стоп (процедурная фигура) обуви нет', () => {
    const body = buildBodyModel({
      gender: 'male',
      heightCm: 180,
      weightKg: 78,
      chestCm: 100,
      waistCm: 86,
      hipsCm: 98,
    })
    const spec = footwearFor([], 'male')
    expect(shoeMeshes(body, spec)).toEqual([])
  })

  it('оболочка смотрит наружу: нормали вершин направлены от центра', () => {
    const ring = (x: number): Vec3[] =>
      Array.from({ length: 40 }, (_, k) => {
        const angle = (2 * Math.PI * k) / 40
        return [x, 2 * Math.sin(angle), 2 * Math.cos(angle)]
      })
    const mesh = shellMesh([ring(0), ring(1), ring(2), ring(3)], [1, 1, 1])
    // Вершина сверху второго кольца: нормаль смотрит вверх.
    const top = 40 + 10
    expect(mesh.normals[top * 3 + 1]).toBeGreaterThan(0.5)
    expect(mesh.indices.length).toBe((3 * 40 * 2 + 40 * 2) * 3)
  })
})
