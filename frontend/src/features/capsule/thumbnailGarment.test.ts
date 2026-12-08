import { describe, expect, it } from 'vitest'
import type { MeshData } from '../avatar/loft'
import type { Measurements } from '../../types/body'
import type { GarmentSceneData } from '../fitting/scene'
import {
  DEFAULT_MEASUREMENTS,
  NEUTRAL_SIZE,
  frameGarment,
  garmentBounds,
  thumbnailGarment,
  thumbnailKey,
  thumbnailMeasurements,
} from './thumbnailGarment'

const saved: Measurements = {
  gender: 'male',
  heightCm: 182,
  weightKg: 80,
  chestCm: 102,
  waistCm: 86,
  hipsCm: 100,
}

/** Сетка из указанных точек (остальные массивы для габаритов не нужны). */
function mesh(points: number[]): MeshData {
  return { positions: new Float32Array(points) } as MeshData
}

function sceneData(meshes: MeshData[], collars: MeshData[] = []): GarmentSceneData {
  return { meshes, collars, facings: [], linings: [], trims: mesh([]) }
}

describe('thumbnailMeasurements', () => {
  it('берёт мерки человека для вещи его пола и унисекс', () => {
    expect(thumbnailMeasurements({ gender: 'male' }, saved)).toBe(saved)
    expect(thumbnailMeasurements({ gender: 'unisex' }, saved)).toBe(saved)
  })

  it('для вещи другого пола или без мерок берёт типичный манекен', () => {
    expect(thumbnailMeasurements({ gender: 'female' }, saved)).toBe(DEFAULT_MEASUREMENTS.female)
    expect(thumbnailMeasurements({ gender: 'male' }, null)).toBe(DEFAULT_MEASUREMENTS.male)
    expect(thumbnailMeasurements({ gender: 'unisex' }, null)).toBe(DEFAULT_MEASUREMENTS.female)
  })
})

describe('thumbnailGarment', () => {
  it('строит вещь в цвете товара и нейтральном размере без зон сетки', () => {
    const garment = thumbnailGarment({ category: 'jeans', color_hex: '#1f3a5f', title: 'Джинсы' })
    expect(garment).toEqual({
      category: 'jeans',
      colorHex: '#1f3a5f',
      title: 'Джинсы',
      option: NEUTRAL_SIZE,
    })
    expect(NEUTRAL_SIZE.zones).toHaveLength(0)
  })
})

describe('thumbnailKey', () => {
  it('различает товары и фигуры, но стабилен для одинаковых', () => {
    const key = thumbnailKey(5, saved)
    expect(thumbnailKey(5, { ...saved })).toBe(key)
    expect(thumbnailKey(6, saved)).not.toBe(key)
    expect(thumbnailKey(5, { ...saved, waistCm: 90 })).not.toBe(key)
    expect(thumbnailKey(5, { ...saved, inseamCm: 80 })).not.toBe(key)
  })
})

describe('garmentBounds', () => {
  it('охватывает основные детали и воротники', () => {
    const bounds = garmentBounds(sceneData([mesh([-10, 90, -5, 10, 150, 6])], [mesh([0, 160, 8])]))
    expect(bounds).toEqual({ min: [-10, 90, -5], max: [10, 160, 8] })
  })

  it('без сеток возвращает null', () => {
    expect(garmentBounds(sceneData([]))).toBeNull()
  })
})

describe('frameGarment', () => {
  const low: [number, number, number] = [-25, 90, -12]
  const high: [number, number, number] = [25, 150, 12]
  const bounds = { min: low, max: high }

  it('смотрит строго спереди, без наклона, вещь чуть ниже центра кадра', () => {
    const framing = frameGarment(bounds, 0.8)
    expect(framing.position[0]).toBe(0)
    expect(framing.position[1]).toBe(framing.target[1])
    expect(framing.target[1]).toBeGreaterThan(120)
    expect(framing.target[1]).toBeLessThan(125)
    expect(framing.position[2]).toBeGreaterThan(high[2])
  })

  it('вещь целиком помещается в кадр по высоте и ширине', () => {
    const aspect = 0.8
    const { halfHeight } = frameGarment(bounds, aspect)
    const { target } = frameGarment(bounds, aspect)
    expect(target[1] - halfHeight).toBeLessThan(low[1])
    expect(target[1] + halfHeight).toBeGreaterThan(high[1])
    expect(halfHeight * aspect).toBeGreaterThan(25)
  })

  it('для широкой вещи кадр задаёт ширина', () => {
    const wide = {
      min: [-60, 90, -12] as [number, number, number],
      max: high.map((v, i) => (i === 0 ? 60 : v)) as [number, number, number],
    }
    const { halfHeight } = frameGarment(wide, 0.8)
    expect(halfHeight * 2 * 0.8).toBeGreaterThanOrEqual(120)
  })
})
