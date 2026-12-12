// Тесты места для кистей: ткань у кисти вминается внутрь, вдали от кистей не меняется.
import { describe, expect, it } from 'vitest'
import { loftMesh, type LoftRing } from '../avatar/loft'
import { NO_FEATURES } from '../avatar/profile'
import { PART } from '../avatar/humanModel'
import { HAND_GAP_CM, handClouds, innerHandEdge, yieldToHands, type HandCloud } from './handRoom'

/** Кольцо-круг радиуса radius на высоте y. */
function ring(y: number, radius: number): LoftRing {
  return {
    y,
    a: radius,
    b: radius,
    centerX: 0,
    centerZ: 0,
    color: [1, 1, 1],
    features: NO_FEATURES,
    foldDepth: 0,
  }
}

/** «Кисть» — облако точек у правого бока цилиндра (x от 17 до 19 см) на высотах 70–80. */
function handAt(innerX: number): HandCloud {
  const values: number[] = []
  for (let y = 70; y <= 80; y += 0.5) {
    for (let z = -3; z <= 3; z += 0.5) values.push(innerX, y, z, innerX + 2, y, z)
  }
  return { side: 1, points: Float32Array.from(values) }
}

describe('кисти тела', () => {
  it('берутся нижние вершины каждой руки', () => {
    const positions = new Float32Array([10, 60, 0, 10, 100, 0, -10, 62, 0, 0, 90, 0])
    const parts = new Uint8Array([PART.armPositiveX, PART.armPositiveX, PART.armNegativeX, 0])
    const [right, left] = handClouds({ positions, parts, count: 4 }, 170)
    expect(right?.points.length).toBe(3)
    expect(left?.points.length).toBe(3)
  })

  it('внутренний край кисти — ближняя к телу точка около заданной высоты', () => {
    expect(innerHandEdge(handAt(17), 75, 0)).toBe(17)
    expect(innerHandEdge(handAt(17), 40, 0)).toBeNull()
  })
})

describe('вмятина у кисти', () => {
  const mesh = loftMesh([ring(60, 18), ring(75, 18), ring(90, 18)])

  it('ткань у кисти уходит внутрь края кисти с зазором', () => {
    const dented = yieldToHands(mesh, [handAt(17)])
    const layout = dented.layout!
    let deepest = Infinity
    for (let row = layout.firstRow; row <= layout.lastRow; row += 1) {
      const offset = row * layout.columns * 3
      if (Math.abs(dented.positions[offset + 1]! - 75) < 1) {
        deepest = Math.min(deepest, dented.positions[offset]!)
      }
    }
    expect(deepest).toBeLessThanOrEqual(17 - HAND_GAP_CM + 0.05)
  })

  it('без кистей рядом сетка не меняется', () => {
    expect(yieldToHands(mesh, [handAt(30)])).toBe(mesh)
    expect(yieldToHands(mesh, [])).toBe(mesh)
  })
})
