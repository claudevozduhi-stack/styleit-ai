// «Холст» детали одежды: точки задаются как на выкройке — сдвигом от середины переда или
// спинки (см по окружности) и расстоянием от края (см по поверхности), а ложатся на сетку.
import type { GridLayout, MeshData } from '../avatar/loft'
import { edgePath, pathLength, pointNearEdge, type SurfacePoint } from './surfacePath'

/** Точка выкройки: сдвиг вдоль окружности от середины и расстояние от края, см. */
export type PatternPoint = readonly [number, number]

/** Сколько точек на сантиметр линии: плавно даже на изгибах. */
const SAMPLES_PER_CM = 1.5

/** Деталь, на которой рисуются детали кроя. */
export interface PatternCanvas {
  mesh: MeshData
  layout: GridLayout
  /** От какого края считается расстояние: 'top' — от горловины или пояса, 'bottom' — от низа. */
  edge: 'bottom' | 'top'
  /** Столбец середины переда (+Z) и спинки (−Z). */
  front: number
  back: number
  /** Сантиметров по окружности на один столбец на расстоянии d от края. */
  spacing: (distanceCm: number) => number
  /** Четверть окружности (от середины до бокового шва), см, на расстоянии d от края. */
  quarter: (distanceCm: number) => number
}

/** Готовит холст детали: середины переда и спинки, шаг столбцов по расстоянию от края. */
export function patternCanvas(
  mesh: MeshData,
  layout: GridLayout,
  edge: 'bottom' | 'top',
): PatternCanvas {
  const around = layout.columns - 1
  const cache = new Map<number, number>()
  const spacing = (distanceCm: number) => {
    const key = Math.round(distanceCm * 2) / 2
    const known = cache.get(key)
    if (known !== undefined) return known
    // Окружность на этом расстоянии от края: замкнутая линия по поверхности.
    const value = pathLength(edgePath(mesh, layout, edge, key)) / around || 1
    cache.set(key, value)
    return value
  }
  return {
    mesh,
    layout,
    edge,
    front: around / 4,
    back: (around * 3) / 4,
    spacing,
    quarter: (distanceCm) => spacing(distanceCm) * (around / 4),
  }
}

/** Точка выкройки на поверхности относительно середины center (столбец). */
export function surfacePoint(
  canvas: PatternCanvas,
  center: number,
  point: PatternPoint,
): SurfacePoint {
  const [offset, distance] = point
  const column = center + offset / canvas.spacing(distance)
  return pointNearEdge(canvas.mesh, canvas.layout, canvas.edge, column, distance)
}

/** Ломаная выкройки → точки поверхности, с промежуточными точками для плавности. */
export function patternPath(
  canvas: PatternCanvas,
  center: number,
  points: PatternPoint[],
  closed = false,
): SurfacePoint[] {
  const corners = closed ? [...points, points[0] as PatternPoint] : points
  const path: SurfacePoint[] = []
  for (let index = 0; index + 1 < corners.length; index += 1) {
    const [x0, y0] = corners[index] as PatternPoint
    const [x1, y1] = corners[index + 1] as PatternPoint
    const steps = Math.max(Math.ceil(Math.hypot(x1 - x0, y1 - y0) * SAMPLES_PER_CM), 1)
    for (let step = 0; step < steps; step += 1) {
      const t = step / steps
      path.push(surfacePoint(canvas, center, [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]))
    }
  }
  const last = corners[corners.length - 1] as PatternPoint
  path.push(surfacePoint(canvas, center, last))
  return path
}

/** Плавная кривая по формуле: shape(t) для t от 0 до 1. */
export function curve(shape: (t: number) => PatternPoint, samples = 24): PatternPoint[] {
  return Array.from({ length: samples + 1 }, (_, index) => shape(index / samples))
}
