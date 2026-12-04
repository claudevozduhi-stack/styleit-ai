// Карман-кенгуру худи объёмом: отдельный слой ткани поверх переда. Внутри контура
// кармана ткань выступает наружу мягкой подушкой, у косых входов край кармана отстоит
// сильнее, а под ним — тень проёма; у пришитых краёв — лёгкая тень. Контур общий со
// строчкой кармана (topDetails.ts), поэтому строчка ложится по краю объёма.
import { gridNormals, smoothNormalsVertically } from '../avatar/loftGrid'
import { partRows, type MeshData } from '../avatar/loft'
import { patternCanvas, type PatternPoint } from './patternCanvas'
import { columnPaths } from './quilting'

/**
 * Контур кармана на выкройке переда (сдвиг от середины, расстояние от низа, см), inset —
 * отступ внутрь (для строчки). Стороны 1→2 и 4→5 (от 0) — косые входы для рук.
 */
export function kangarooPocket(inset = 0): PatternPoint[] {
  return [
    [-16 + inset, 7 + inset],
    [16 - inset, 7 + inset],
    [16 - inset, 13],
    [12 - inset, 24 - inset],
    [-12 + inset, 24 - inset],
    [-16 + inset, 13],
  ]
}

/** Номера сторон контура, которые являются входами (сторона i — от точки i к i+1). */
const OPENING_SIDES: ReadonlySet<number> = new Set([2, 4])

/** Толщина подушки кармана, см, и ширина скругления у края. */
const POCKET_PUFF_CM = 0.45
const POCKET_ROUND_CM = 1.6
/** Насколько дальше от переда отстоит край у входа, см. */
const OPENING_LIFT_CM = 0.35
/** Тень проёма у входа и тень у пришитых краёв: глубина и ширина полосы, см. */
const OPENING_SHADE = 0.5
const OPENING_SHADE_CM = 1.2
const SEWN_SHADE = 0.18
const SEWN_SHADE_CM = 0.7

/** Полоса высот от низа, где карман и его тени, см: вне её перед не меняется. */
const POCKET_ZONE_CM: readonly [number, number] = [5, 26]

/** Расстояние до стороны контура со знаком (внутри < 0) и номер ближайшей стороны. */
export function pocketDistance(point: PatternPoint): { distance: number; side: number } {
  const outline = kangarooPocket()
  let distance = Number.NEGATIVE_INFINITY
  let side = 0
  outline.forEach((start, index) => {
    const end = outline[(index + 1) % outline.length] as PatternPoint
    const dx = end[0] - start[0]
    const dy = end[1] - start[1]
    const length = Math.hypot(dx, dy) || 1
    // Контур обходится против часовой стрелки: внешняя нормаль — (dy, −dx).
    const along = ((point[0] - start[0]) * dy - (point[1] - start[1]) * dx) / length
    if (along > distance) {
      distance = along
      side = index
    }
  })
  return { distance, side }
}

/** Плавный рост от 0 к 1 на отрезке [0, width]. */
function smooth(value: number, width: number): number {
  const t = Math.min(Math.max(value / width, 0), 1)
  return t * t * (3 - 2 * t)
}

/** Сдвиг наружу и доля света точки переда с координатами выкройки point. */
export function pocketShape(point: PatternPoint): { push: number; shade: number } {
  const { distance, side } = pocketDistance(point)
  const opening = OPENING_SIDES.has(side)
  if (distance < 0) {
    const puff = POCKET_PUFF_CM * smooth(-distance, POCKET_ROUND_CM)
    // У входа край кармана не пришит и чуть отходит от переда.
    const lift = opening ? OPENING_LIFT_CM * (1 - smooth(-distance, POCKET_ROUND_CM * 2)) : 0
    return { push: puff + lift, shade: 1 }
  }
  const depth = opening ? OPENING_SHADE : SEWN_SHADE
  const width = opening ? OPENING_SHADE_CM : SEWN_SHADE_CM
  return { push: 0, shade: 1 - depth * (1 - smooth(distance, width)) }
}

/**
 * Перед худи с объёмным карманом: вершины решётки туловища сдвинуты наружу по нормали,
 * цвет у краёв затенён, нормали пересчитаны. Координаты выкройки вершины — как у строчки:
 * расстояние от низа по столбцу и сдвиг от середины переда по окружности.
 */
export function puffPocket(mesh: MeshData): MeshData {
  const layout = mesh.layout
  if (!layout || !layout.openBottom) return mesh
  const { rows, columns, firstRow } = layout
  const canvas = patternCanvas(mesh, layout, 'bottom')
  const paths = columnPaths(mesh)
  const positions = mesh.positions.slice()
  const colors = mesh.colors.slice()
  const { from, to } = partRows(layout)
  for (let row = from; row <= to; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const vertex = row * columns + column
      const distance = (paths[vertex] as number) - (paths[firstRow * columns + column] as number)
      if (distance < POCKET_ZONE_CM[0] || distance > POCKET_ZONE_CM[1]) continue
      // Сдвиг от середины переда; столбцы за спиной далеко от кармана.
      const offset = (column - canvas.front) * canvas.spacing(distance)
      const { push, shade } = pocketShape([offset, distance])
      for (let axis = 0; axis < 3; axis += 1) {
        const index = vertex * 3 + axis
        positions[index] = (positions[index] as number) + (mesh.normals[index] as number) * push
        colors[index] = (colors[index] as number) * shade
      }
    }
  }
  const normals = mesh.normals.slice()
  const raw = gridNormals(Array.from(positions.subarray(0, rows * columns * 3)), rows, columns - 1)
  normals.set(smoothNormalsVertically(raw, rows, columns, undefined, partRows(layout)))
  return { ...mesh, positions, colors, normals }
}
