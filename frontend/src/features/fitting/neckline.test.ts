// Тесты выреза горловины: вид по названию, форма V и круглого выреза, край опускается
// спереди по самой поверхности, спинка не меняется.
import { describe, expect, it } from 'vitest'
import { DEFAULT_LOFT, loftMesh, type LoftRing, type MeshData } from '../avatar/loft'
import { NO_FEATURES } from '../avatar/profile'
import { cutNeckline, necklineDrop, necklineFor } from './neckline'

/** Верх-труба радиуса 20 см от y = 100 (низ) до y = 150 (горловина) с подгибом. */
function top(): MeshData {
  const ring = (y: number): LoftRing => ({
    y,
    a: 20,
    b: 20,
    centerX: 0,
    centerZ: 0,
    color: [0.5, 0.5, 0.5],
    features: NO_FEATURES,
    foldDepth: 0,
  })
  return loftMesh([ring(100), ring(125), ring(150)], {
    ...DEFAULT_LOFT,
    stepsPerSpan: 20,
    edgeThickness: 0.6,
  })
}

/** Высота вершины края горловины в столбце, ближайшем к направлению angle. */
function edgeY(mesh: MeshData, angle: number): number {
  const layout = mesh.layout!
  let best = 0
  let bestGap = Infinity
  for (let column = 0; column < layout.columns - 1; column += 1) {
    const vertex = layout.lastRow * layout.columns + column
    const a = Math.atan2(mesh.positions[vertex * 3 + 2]!, mesh.positions[vertex * 3]!)
    const gap = Math.abs(Math.atan2(Math.sin(a - angle), Math.cos(a - angle)))
    if (gap < bestGap) {
      bestGap = gap
      best = vertex
    }
  }
  return mesh.positions[best * 3 + 1]!
}

describe('вырез по названию', () => {
  it('V-образный вырез у футболки и платья, у брюк выреза нет', () => {
    expect(necklineFor('tshirt', 'Хлопковая футболка с V-образным вырезом')?.kind).toBe('v')
    expect(necklineFor('dress', 'Платье с глубоким вырезом')?.kind).toBe('scoop')
    expect(necklineFor('tshirt', 'Футболка с небольшим принтом на груди')).toBeNull()
    expect(necklineFor('trousers', 'Брюки с V-образным вырезом')).toBeNull()
  })

  it('глубина наибольшая посередине переда и сходит на нет к плечам', () => {
    const cut = necklineFor('tshirt', 'V-образный вырез')!
    const front = Math.PI / 2
    expect(necklineDrop(cut, front)).toBe(cut.depthCm)
    expect(necklineDrop(cut, front + cut.halfAngle / 2)).toBeCloseTo(cut.depthCm / 2, 6)
    expect(necklineDrop(cut, front + cut.halfAngle)).toBe(0)
    expect(necklineDrop(cut, -Math.PI / 2)).toBe(0)
  })
})

describe('cutNeckline', () => {
  const cut = necklineFor('tshirt', 'V-образный вырез')!
  const mesh = top()
  const cutMesh = cutNeckline(mesh, cut)

  it('спереди край опущен на глубину выреза, сзади на месте', () => {
    expect(edgeY(cutMesh, Math.PI / 2)).toBeCloseTo(150 - cut.depthCm, 0)
    expect(edgeY(cutMesh, -Math.PI / 2)).toBeCloseTo(150, 6)
  })

  it('вершины остаются на поверхности ткани и не опускаются ниже зоны выреза', () => {
    const layout = cutMesh.layout!
    // Только сама деталь: кольца подгиба над краем завёрнуты внутрь.
    const from = layout.firstRow * layout.columns
    for (let vertex = from; vertex < (layout.lastRow + 1) * layout.columns; vertex += 1) {
      const x = cutMesh.positions[vertex * 3]!
      const y = cutMesh.positions[vertex * 3 + 1]!
      const z = cutMesh.positions[vertex * 3 + 2]!
      if (y > 150 || y < 101) continue
      expect(Math.hypot(x, z)).toBeCloseTo(20, 1)
    }
    expect(cutMesh.indices.length).toBe(mesh.indices.length)
  })
})
