import { describe, expect, it } from 'vitest'
import type { MeshData } from '../avatar/loft'
import type { GarmentSceneData } from '../fitting/scene'
import {
  STANDARD_FIGURES,
  NEUTRAL_SIZE,
  frameGarment,
  garmentBounds,
  thumbnailGarment,
  thumbnailKey,
  thumbnailMeasurements,
  thumbnailSubject,
} from './thumbnailGarment'

/** Сетка из указанных точек (остальные массивы для габаритов не нужны). */
function mesh(points: number[]): MeshData {
  return { positions: new Float32Array(points) } as MeshData
}

function sceneData(meshes: MeshData[], collars: MeshData[] = []): GarmentSceneData {
  return { meshes, collars, facings: [], linings: [], trims: mesh([]) }
}

describe('thumbnailMeasurements', () => {
  it('берёт стандартную фигуру пола вещи, унисекс — женскую', () => {
    expect(thumbnailMeasurements({ gender: 'male' })).toBe(STANDARD_FIGURES.male)
    expect(thumbnailMeasurements({ gender: 'female' })).toBe(STANDARD_FIGURES.female)
    expect(thumbnailMeasurements({ gender: 'unisex' })).toBe(STANDARD_FIGURES.female)
  })

  it('у стандартной фигуры почти прямые бока: талия близка к груди и бёдрам', () => {
    for (const figure of Object.values(STANDARD_FIGURES)) {
      expect(figure.chestCm - figure.waistCm).toBeLessThanOrEqual(10)
      expect(figure.hipsCm - figure.waistCm).toBeLessThanOrEqual(12)
    }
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

describe('thumbnailSubject', () => {
  it('одежда — вещь в нейтральном размере, аксессуар — аксессуар, у обуви миниатюры нет', () => {
    const base = { color_hex: '#123456', title: 'Вещь' }
    expect(thumbnailSubject({ ...base, category: 'jeans' })?.kind).toBe('garment')
    expect(thumbnailSubject({ ...base, category: 'bag' })).toEqual({
      kind: 'accessory',
      accessory: { category: 'bag', colorHex: '#123456', title: 'Вещь' },
    })
    expect(thumbnailSubject({ ...base, category: 'shoes' })).toBeNull()
  })
})

describe('thumbnailKey', () => {
  it('зависит только от товара: картинка одинакова для всех', () => {
    expect(thumbnailKey(5)).toBe(thumbnailKey(5))
    expect(thumbnailKey(6)).not.toBe(thumbnailKey(5))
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
