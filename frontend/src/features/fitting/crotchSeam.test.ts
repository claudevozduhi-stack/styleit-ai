// Тесты шагового шва брюк: купол низа туловищной детали сжат по ширине, но не по глубине.
import { describe, expect, it } from 'vitest'
import type { SizeOption } from '../../types/analysis'
import type { MeshData } from '../avatar/loft'
import { buildBodyModel } from '../avatar/sections'
import { buildGarment, type GarmentPart } from './garment'
import { garmentMeshes } from './scene'
import { SEAM_DROP_SHARE, pinchCrotchSeam } from './crotchSeam'

const body = buildBodyModel({
  gender: 'male',
  heightCm: 180,
  weightKg: 78,
  chestCm: 100,
  waistCm: 86,
  hipsCm: 98,
})

const option: SizeOption = {
  size_label: 'M',
  size_order: 0,
  score: 0,
  zones: [
    { zone: 'waist', body_cm: 86, size_min_cm: 86, size_max_cm: 92, excess_cm: 2, fit: 'good' },
    { zone: 'hips', body_cm: 98, size_min_cm: 98, size_max_cm: 104, excess_cm: 2, fit: 'good' },
  ],
}

/** Сетка туловищной детали брюк (с куполом снизу). */
function trouserTorso(): MeshData {
  const parts = buildGarment(body, 'trousers', option, '#333333', 'product')
  const index = parts.findIndex((part: GarmentPart) => part.kind === 'torso')
  return garmentMeshes(parts)[index] as MeshData
}

/** Размах кольца решётки по x и z и его высота. */
function ringSpan(mesh: MeshData, row: number): { width: number; depth: number; y: number } {
  const columns = mesh.layout?.columns ?? 0
  const xs: number[] = []
  const zs: number[] = []
  for (let k = 0; k < columns; k += 1) {
    xs.push(mesh.positions[(row * columns + k) * 3] as number)
    zs.push(mesh.positions[(row * columns + k) * 3 + 2] as number)
  }
  return {
    width: Math.max(...xs) - Math.min(...xs),
    depth: Math.max(...zs) - Math.min(...zs),
    y: mesh.positions[row * columns * 3 + 1] as number,
  }
}

describe('шаговый шов брюк', () => {
  it('низ купола — узкий клин спереди назад, а не круглый «мешочек»', () => {
    const before = trouserTorso()
    const after = pinchCrotchSeam(before)
    const bottomBefore = ringSpan(before, 0)
    const bottomAfter = ringSpan(after, 0)
    // Клин глубже, чем шире; у круглого купола было наоборот примерно поровну.
    expect(bottomAfter.depth).toBeGreaterThan(bottomAfter.width * 3)
    expect(bottomAfter.depth).toBeGreaterThan(bottomBefore.depth * 2)
    expect(bottomAfter.width).toBeLessThanOrEqual(bottomBefore.width)
  })

  it('шов не провисает: купол поднят к краю детали, сама деталь не меняется', () => {
    const before = trouserTorso()
    const after = pinchCrotchSeam(before)
    const firstRow = before.layout?.firstRow ?? 0
    const edgeY = ringSpan(before, firstRow).y
    const dropBefore = edgeY - ringSpan(before, 0).y
    const dropAfter = edgeY - ringSpan(after, 0).y
    expect(dropAfter).toBeCloseTo(dropBefore * SEAM_DROP_SHARE, 5)
    // Кольца самой детали (выше купола) остаются на месте.
    const columns = before.layout?.columns ?? 0
    const start = firstRow * columns * 3
    expect(Array.from(after.positions.subarray(start, start + columns * 3))).toEqual(
      Array.from(before.positions.subarray(start, start + columns * 3)),
    )
  })

  it('деталь без закрытого низа возвращается без изменений', () => {
    const parts = buildGarment(body, 'tshirt', option, '#333333', 'product')
    const mesh = garmentMeshes(parts)[0] as MeshData
    expect(pinchCrotchSeam(mesh)).toBe(mesh)
  })
})
