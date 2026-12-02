// Тесты разъёмных стыков манекена: где проходят плоскости и где стык виден.
import { describe, expect, it } from 'vitest'
import { testHumanModel as model } from '../../tests/humanModelFixture'
import { fitHuman } from './humanFit'
import { humanMeshData } from './humanMesh'
import { PART, jointPosition } from './humanModel'
import { seamAttributes, seamPlanes } from './mannequinSeams'

const fitted = fitHuman(model, {
  gender: 'female',
  heightCm: 168,
  weightKg: 60,
  chestCm: 90,
  waistCm: 70,
  hipsCm: 96,
})
const seams = seamPlanes(model, fitted.positions)
const attributes = seamAttributes(model, fitted.positions, seams)

/** Самая большая маска канала channel среди вершин части part. */
function maxMask(part: number, channel: number): number {
  let result = 0
  for (let vertex = 0; vertex < model.vertexCount; vertex += 1) {
    if (model.parts[vertex] !== part) continue
    result = Math.max(result, attributes.masks[vertex * 3 + channel] as number)
  }
  return result
}

/** Есть ли треугольник, который пересекает плоскость канала channel при видимом стыке. */
function seamCrossesPart(part: number, channel: number): boolean {
  for (let corner = 0; corner < model.indices.length; corner += 3) {
    const vertices = [0, 1, 2].map((offset) => model.indices[corner + offset] as number)
    if (!vertices.every((vertex) => model.parts[vertex] === part)) continue
    const distances = vertices.map((vertex) => attributes.distances[vertex * 3 + channel] as number)
    const masks = vertices.map((vertex) => attributes.masks[vertex * 3 + channel] as number)
    const crosses = Math.min(...distances) < 0 && Math.max(...distances) > 0
    if (crosses && Math.min(...masks) > 0.9) return true
  }
  return false
}

describe('стыки манекена', () => {
  it('нормали плоскостей единичные и направлены вдоль костей', () => {
    for (const plane of [seams.neck, seams.shoulders.positive, seams.wrists.negative]) {
      expect(Math.hypot(...plane.normal)).toBeCloseTo(1, 6)
    }
    // Шея идёт вверх, предплечье правой руки (x < 0) — вниз.
    expect(seams.neck.normal[1]).toBeGreaterThan(0.8)
    expect(seams.wrists.negative.normal[1]).toBeLessThan(-0.5)
  })

  it('запястье — между локтем и кистью, ближе к кисти', () => {
    const elbow = jointPosition(model, fitted.positions, 'l-elbow')
    const hand = jointPosition(model, fitted.positions, 'l-hand')
    const wrist = seams.wrists.positive.point
    expect(wrist[1]).toBeLessThan(elbow[1])
    expect(wrist[1]).toBeGreaterThan(hand[1])
    expect(Math.abs(wrist[1] - hand[1])).toBeLessThan(Math.abs(wrist[1] - elbow[1]))
  })

  it('линии шеи, плеч и запястий замыкаются на своих частях тела', () => {
    expect(seamCrossesPart(PART.torso, 0) || seamCrossesPart(PART.head, 0)).toBe(true)
    for (const arm of [PART.armPositiveX, PART.armNegativeX]) {
      expect(seamCrossesPart(arm, 1)).toBe(true)
      expect(seamCrossesPart(arm, 2)).toBe(true)
    }
  })

  it('стыков рук нет на ногах и на туловище, стыка шеи — на ногах', () => {
    for (const leg of [PART.legPositiveX, PART.legNegativeX]) {
      expect(maxMask(leg, 0)).toBe(0)
      expect(maxMask(leg, 1)).toBe(0)
      expect(maxMask(leg, 2)).toBe(0)
    }
    expect(maxMask(PART.torso, 2)).toBe(0)
    expect(maxMask(PART.torso, 1)).toBeLessThan(0.5)
  })

  it('сетка тела несёт стыки для каждой вершины', () => {
    const mesh = humanMeshData(model, fitted.positions, [1, 1, 1])
    expect(mesh.seams?.distances).toHaveLength(model.vertexCount * 3)
    expect(mesh.seams?.masks).toHaveLength(model.vertexCount * 3)
  })
})
