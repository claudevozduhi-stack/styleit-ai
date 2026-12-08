import { describe, expect, it } from 'vitest'
import type { LoftRing, MeshData } from '../avatar/loft'
import type { GarmentPart } from '../fitting/garment'
import type { GarmentSceneData } from '../fitting/scene'
import { FLAT_DEPTH_SHARE, pressFlat, pressMesh, smoothParts } from './flatLay'

/** Сетка из точек и нормалей (остальные массивы здесь не нужны). */
function mesh(positions: number[], normals: number[]): MeshData {
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
  } as MeshData
}

describe('smoothParts', () => {
  it('убирает складки, заломы, натяжение и провисание, не трогая форму', () => {
    const ring = {
      y: 100,
      a: 20,
      b: 12,
      centerX: 0,
      centerZ: 1,
      foldDepth: 1.5,
      strain: 0.4,
      creases: [0.3, 0.2],
      sag: [1, 2],
    } as LoftRing
    const part = { kind: 'torso', rings: [ring], foldCount: 9 } as GarmentPart
    const [smooth] = smoothParts([part])
    const [flatRing] = (smooth as GarmentPart).rings
    expect(flatRing).toMatchObject({ y: 100, a: 20, b: 12, foldDepth: 0, strain: 0 })
    expect(flatRing?.creases).toBeUndefined()
    expect(flatRing?.sag).toBeUndefined()
    // Исходная деталь не меняется.
    expect(ring.foldDepth).toBe(1.5)
  })
})

describe('pressMesh', () => {
  it('сжимает глубину к центру и разворачивает нормали к камере', () => {
    const pressed = pressMesh(mesh([0, 0, 10, 0, 0, -10], [1, 0, 1, 0, 0, -1]), 0, 0.5)
    expect(Array.from(pressed.positions)).toEqual([0, 0, 5, 0, 0, -5])
    const [nx, , nz] = Array.from(pressed.normals)
    // Наклонная нормаль сильнее смотрит вперёд, длина остаётся единичной.
    expect(nz as number).toBeGreaterThan(nx as number)
    expect(Math.hypot(nx as number, 0, nz as number)).toBeCloseTo(1)
  })
})

describe('pressFlat', () => {
  it('сжимает все сетки вещи вокруг середины по глубине', () => {
    const body = mesh([0, 0, 20, 0, 0, 0], [0, 0, 1, 0, 0, 1])
    const data: GarmentSceneData = {
      meshes: [body],
      trims: mesh([0, 0, 20], [0, 0, 1]),
      collars: [mesh([0, 0, 0], [0, 0, 1])],
      facings: [],
      linings: [],
    }
    const flat = pressFlat(data)
    const depth =
      (flat.meshes[0]?.positions[2] as number) - (flat.meshes[0]?.positions[5] as number)
    expect(depth).toBeCloseTo(20 * FLAT_DEPTH_SHARE)
    expect(flat.trims.positions[2]).toBeCloseTo(10 + 10 * FLAT_DEPTH_SHARE)
    expect(flat.collars[0]?.positions[2]).toBeCloseTo(10 - 10 * FLAT_DEPTH_SHARE)
  })
})
