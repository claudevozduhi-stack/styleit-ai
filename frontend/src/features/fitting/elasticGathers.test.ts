// Тесты сборок под резинкой: форма складок и сетка штанины над манжетой.
import { describe, expect, it } from 'vitest'
import { DEFAULT_LOFT, loftMesh, type LoftRing, type MeshData } from '../avatar/loft'
import { NO_FEATURES } from '../avatar/profile'
import { ELASTIC_CUFF, ELASTIC_WAIST, elasticShape, foldWave, gatherAtEdge } from './elasticGathers'

/** Штанина-труба радиуса 7 см от y = 10 до y = 80 с подгибом снизу. */
function leg(capTop = false): MeshData {
  const ring = (y: number): LoftRing => ({
    y,
    a: 7,
    b: 7,
    centerX: 0,
    centerZ: 0,
    color: [0.5, 0.5, 0.5],
    features: NO_FEATURES,
    foldDepth: 0,
  })
  return loftMesh([ring(10), ring(45), ring(80)], {
    ...DEFAULT_LOFT,
    stepsPerSpan: 20,
    edgeThickness: 0.6,
    capTop,
  })
}

/** Горизонтальный радиус вершины. */
const radius = (mesh: MeshData, vertex: number) =>
  Math.hypot(mesh.positions[vertex * 3] as number, mesh.positions[vertex * 3 + 2] as number)

describe('форма сборок', () => {
  it('волна замкнута по окружности и лежит в 0..1', () => {
    expect(foldWave(0, 12)).toBeCloseTo(foldWave(2 * Math.PI, 12), 6)
    for (let angle = 0; angle < 6.3; angle += 0.05) {
      expect(foldWave(angle, 12)).toBeGreaterThanOrEqual(0)
      expect(foldWave(angle, 12)).toBeLessThanOrEqual(1)
    }
  })

  it('на резинке складки мельче, чем сразу за ней, а вдали складок нет', () => {
    const onBand = elasticShape(ELASTIC_WAIST, 2, 1).push
    const beyond = elasticShape(ELASTIC_WAIST, ELASTIC_WAIST.bandCm + 1, 1).push
    expect(beyond).toBeGreaterThan(onBand)
    expect(elasticShape(ELASTIC_WAIST, 30, 1)).toEqual({ push: 0, shade: 1 })
    expect(elasticShape(ELASTIC_CUFF, ELASTIC_CUFF.bandCm + 2, 0).shade).toBeLessThan(1)
  })
})

describe('штанина над манжетой', () => {
  it('ткань над манжетой напускается наружу, выше колена не меняется', () => {
    const mesh = leg()
    const gathered = gatherAtEdge(mesh, ELASTIC_CUFF)
    const { rows, columns } = mesh.layout!
    let bloused = 0
    for (let vertex = 0; vertex < rows * columns; vertex += 1) {
      const y = mesh.positions[vertex * 3 + 1] as number
      expect(radius(gathered, vertex)).toBeGreaterThanOrEqual(radius(mesh, vertex) - 1e-3)
      if (y > 40) expect(radius(gathered, vertex)).toBeCloseTo(radius(mesh, vertex), 4)
      else if (radius(gathered, vertex) > radius(mesh, vertex) + 0.5) bloused += 1
    }
    expect(bloused).toBeGreaterThan(columns)
  })

  it('у детали без открытого края сетка не меняется', () => {
    const mesh = leg(true)
    expect(gatherAtEdge(mesh, ELASTIC_WAIST)).toBe(mesh)
  })
})
