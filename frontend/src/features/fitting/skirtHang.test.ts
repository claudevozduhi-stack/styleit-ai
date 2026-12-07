// Тесты подола, висящего от бёдер: под выпуклостью ткань не подходит к телу уступом,
// выше линии бёдер и снаружи ничего не меняется, ткань только отходит наружу.
import { describe, expect, it } from 'vitest'
import { DEFAULT_LOFT, loftMesh, type LoftRing, type MeshData } from '../avatar/loft'
import { NO_FEATURES } from '../avatar/profile'
import { HANG_SLOPE, hangBelowHips } from './skirtHang'

/** Юбка: радиус 20 см, на y = 80 выпуклость 23 см, ниже снова 20 см; пояс на y = 100. */
function bumpySkirt(): MeshData {
  const ring = (y: number, radius: number): LoftRing => ({
    y,
    a: radius,
    b: radius,
    centerX: 0,
    centerZ: 0,
    color: [0.5, 0.5, 0.5],
    features: NO_FEATURES,
    foldDepth: 0,
  })
  return loftMesh([ring(40, 20), ring(60, 20), ring(80, 23), ring(100, 20)], {
    ...DEFAULT_LOFT,
    stepsPerSpan: 10,
    edgeThickness: 0.6,
  })
}

/** Радиус вершины в плане. */
function radius(mesh: MeshData, vertex: number): number {
  return Math.hypot(mesh.positions[vertex * 3]!, mesh.positions[vertex * 3 + 2]!)
}

describe('hangBelowHips', () => {
  const mesh = bumpySkirt()
  const hung = hangBelowHips(mesh, 80)
  const layout = mesh.layout!

  it('ниже бёдер радиус сужается вниз не круче HANG_SLOPE', () => {
    for (let row = layout.firstRow; row < layout.lastRow; row += 1) {
      const vertex = row * layout.columns
      const y = hung.positions[vertex * 3 + 1]!
      if (y >= 80) continue
      const above = vertex + layout.columns
      const dy = hung.positions[above * 3 + 1]! - y
      expect(radius(hung, vertex)).toBeGreaterThanOrEqual(
        radius(hung, above) - HANG_SLOPE * dy - 1e-3,
      )
    }
  })

  it('ткань только отходит наружу, выше бёдер не меняется', () => {
    for (let vertex = 0; vertex < layout.rows * layout.columns; vertex += 1) {
      expect(radius(hung, vertex)).toBeGreaterThanOrEqual(radius(mesh, vertex) - 1e-4)
      if (mesh.positions[vertex * 3 + 1]! > 80.5)
        expect(radius(hung, vertex)).toBeCloseTo(radius(mesh, vertex), 6)
    }
  })

  it('высоты вершин и треугольники те же', () => {
    for (let vertex = 0; vertex < layout.rows * layout.columns; vertex += 1)
      expect(hung.positions[vertex * 3 + 1]).toBe(mesh.positions[vertex * 3 + 1])
    expect(hung.indices).toBe(mesh.indices)
  })
})
