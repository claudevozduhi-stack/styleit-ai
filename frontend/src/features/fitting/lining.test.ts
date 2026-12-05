// Тесты подкладки под прозрачной тканью: глубже ткани, короче у подола, только у юбок.
import { describe, expect, it } from 'vitest'
import { DEFAULT_LOFT, loftMesh, type LoftRing } from '../avatar/loft'
import { NO_FEATURES } from '../avatar/profile'
import { LINING_INSET_CM, LINING_SHORT_CM, liningMesh } from './lining'

/** Ровная труба радиуса 25 см от y = 50 до y = 100; openBottom — с подгибом у подола. */
function tube(openBottom: boolean) {
  const ring = (y: number): LoftRing => ({
    y,
    a: 25,
    b: 25,
    centerX: 0,
    centerZ: 0,
    color: [0.5, 0.5, 0.5],
    features: NO_FEATURES,
    foldDepth: 0,
  })
  return loftMesh([ring(50), ring(75), ring(100)], {
    ...DEFAULT_LOFT,
    stepsPerSpan: 20,
    edgeThickness: openBottom ? 0.6 : 0,
    capBottom: !openBottom,
  })
}

/** Вершины, на которые ссылаются треугольники. */
const usedVertices = (indices: Uint32Array) => [...new Set(indices)]

describe('подкладка', () => {
  const mesh = tube(true)
  const lining = liningMesh(mesh)!

  it('лежит глубже ткани на толщину подкладки', () => {
    for (const vertex of usedVertices(lining.indices)) {
      const radius = Math.hypot(
        lining.positions[vertex * 3] as number,
        lining.positions[vertex * 3 + 2] as number,
      )
      expect(radius).toBeCloseTo(25 - LINING_INSET_CM, 1)
    }
  })

  it('короче у подола: прозрачная полоса ткани остаётся снизу', () => {
    const lowest = Math.min(
      ...usedVertices(lining.indices).map((vertex) => lining.positions[vertex * 3 + 1] as number),
    )
    expect(lowest).toBeGreaterThanOrEqual(50 + LINING_SHORT_CM - 0.5)
    expect(lowest).toBeLessThan(50 + LINING_SHORT_CM + 3)
  })

  it('лицевая сторона треугольников смотрит наружу, доли света изнанки нет', () => {
    const [a, b, c] = [...lining.indices.subarray(0, 3)] as [number, number, number]
    const point = (index: number) => [0, 1, 2].map((axis) => lining.positions[index * 3 + axis]!)
    const [pa, pb, pc] = [point(a), point(b), point(c)]
    const u = [0, 1, 2].map((axis) => pb[axis]! - pa[axis]!)
    const v = [0, 1, 2].map((axis) => pc[axis]! - pa[axis]!)
    const normal = [
      u[1]! * v[2]! - u[2]! * v[1]!,
      u[2]! * v[0]! - u[0]! * v[2]!,
      u[0]! * v[1]! - u[1]! * v[0]!,
    ]
    const out = [pa[0]!, 0, pa[2]!]
    expect(normal.reduce((sum, value, axis) => sum + value * out[axis]!, 0)).toBeGreaterThan(0)
    expect(lining.cavity).toBeUndefined()
  })

  it('у детали без открытого низа подкладки нет', () => {
    expect(liningMesh(tube(false))).toBeNull()
  })
})
