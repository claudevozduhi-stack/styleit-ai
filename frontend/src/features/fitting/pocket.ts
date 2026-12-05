// Накладные карманы объёмом: отдельный слой ткани поверх переда. Внутри контура кармана
// ткань выступает наружу мягкой подушкой, у входа край кармана отстоит сильнее, а под ним
// — тень проёма; у пришитых краёв — лёгкая тень. Контуры общие со строчкой карманов
// (topDetails.ts), поэтому строчка ложится по краю объёма. Виды карманов: кенгуру худи,
// два кармана по бокам от молнии, нагрудный карман рубашки и пара накладных с клапанами.
import { gridNormals, smoothNormalsVertically } from '../avatar/loftGrid'
import { partRows, type MeshData } from '../avatar/loft'
import { patternCanvas, type PatternPoint } from './patternCanvas'
import { columnPaths } from './quilting'
import type { PocketKind } from './titleDetails'

/**
 * Контур одного кармана на выкройке переда: выпуклый многоугольник (сдвиг от середины
 * переда, расстояние от края, см) с обходом против часовой стрелки в этих координатах.
 * openings — номера сторон-входов (сторона i — от точки i к i + 1).
 */
export interface PocketOutline {
  points: PatternPoint[]
  openings: number[]
}

/** Карманы одной вещи: от какого края считается расстояние, контуры и толщина подушки. */
export interface PocketSpec {
  edge: 'top' | 'bottom'
  outlines: PocketOutline[]
  puffCm: number
  /** Клапаны над входами (у накладных карманов рубашки). */
  flaps: boolean
}

/** Отражение контура относительно середины переда (порядок обхода сохраняется). */
function mirrored(outline: PocketOutline): PocketOutline {
  const count = outline.points.length
  const points = outline.points.map(([offset, distance]) => [-offset, distance] as const).reverse()
  // Сторона i исходного контура после разворота — сторона count − 2 − i (по модулю count).
  const openings = outline.openings.map((side) => (((count - 2 - side) % count) + count) % count)
  return { points, openings }
}

/** Карман-кенгуру: косые входы по бокам. */
const KANGAROO: PocketOutline = {
  points: [
    [-16, 7],
    [16, 7],
    [16, 13],
    [12, 24],
    [-12, 24],
    [-16, 13],
  ],
  openings: [2, 4],
}

/** Правая половина кенгуру у худи на молнии: между карманами проходит молния. */
const SPLIT_RIGHT: PocketOutline = {
  points: [
    [1.8, 7],
    [16, 7],
    [16, 13],
    [12, 24],
    [1.8, 24],
  ],
  openings: [2],
}

/**
 * Нагрудный карман рубашки слева у владельца (сдвиг по окружности к −X — отрицательный),
 * расстояние от горловины вниз; вход сверху.
 */
const CHEST_LEFT: PocketOutline = {
  points: [
    [-15, 13],
    [-4, 13],
    [-4, 25],
    [-9.5, 27],
    [-15, 25],
  ],
  openings: [0],
}

/** Карманы вещи по виду; null — накладных карманов нет. */
export function pocketSpecFor(kind: PocketKind): PocketSpec | null {
  switch (kind) {
    case 'kangaroo':
      return { edge: 'bottom', outlines: [KANGAROO], puffCm: 0.45, flaps: false }
    case 'split':
      return {
        edge: 'bottom',
        outlines: [SPLIT_RIGHT, mirrored(SPLIT_RIGHT)],
        puffCm: 0.4,
        flaps: false,
      }
    case 'chest':
      return { edge: 'top', outlines: [CHEST_LEFT], puffCm: 0.18, flaps: false }
    case 'patchPair': {
      // Вход закрыт клапаном: тени проёма нет.
      const sewn = { ...CHEST_LEFT, openings: [] }
      return {
        edge: 'top',
        outlines: [sewn, mirrored(sewn)],
        puffCm: 0.22,
        flaps: true,
      }
    }
    case 'none':
      return null
  }
}

/** Пересечение прямых p1 + t·d1 и p2 + s·d2 (не параллельных). */
function intersect(
  p1: PatternPoint,
  d1: PatternPoint,
  p2: PatternPoint,
  d2: PatternPoint,
): PatternPoint {
  const denominator = d1[0] * d2[1] - d1[1] * d2[0]
  const t = ((p2[0] - p1[0]) * d2[1] - (p2[1] - p1[1]) * d2[0]) / denominator
  return [p1[0] + d1[0] * t, p1[1] + d1[1] * t]
}

/** Контур, сдвинутый внутрь на inset см (каждая сторона параллельно себе): для строчки. */
export function insetOutline(points: PatternPoint[], inset: number): PatternPoint[] {
  const shifted = points.map((start, index) => {
    const end = points[(index + 1) % points.length] as PatternPoint
    const direction: PatternPoint = [end[0] - start[0], end[1] - start[1]]
    const length = Math.hypot(direction[0], direction[1]) || 1
    // Внутренняя нормаль при обходе против часовой стрелки — (−dy, dx).
    const inward: PatternPoint = [-direction[1] / length, direction[0] / length]
    const origin: PatternPoint = [start[0] + inward[0] * inset, start[1] + inward[1] * inset]
    return { origin, direction }
  })
  return shifted.map((line, index) => {
    const previous = shifted[(index + shifted.length - 1) % shifted.length] as typeof line
    return intersect(previous.origin, previous.direction, line.origin, line.direction)
  })
}

/** Расстояние до стороны контура со знаком (внутри < 0) и номер ближайшей стороны. */
export function outlineDistance(
  outline: PocketOutline,
  point: PatternPoint,
): { distance: number; side: number } {
  const { points } = outline
  let distance = Number.NEGATIVE_INFINITY
  let side = 0
  points.forEach((start, index) => {
    const end = points[(index + 1) % points.length] as PatternPoint
    const dx = end[0] - start[0]
    const dy = end[1] - start[1]
    const length = Math.hypot(dx, dy) || 1
    // Обход против часовой стрелки: внешняя нормаль — (dy, −dx).
    const along = ((point[0] - start[0]) * dy - (point[1] - start[1]) * dx) / length
    if (along > distance) {
      distance = along
      side = index
    }
  })
  return { distance, side }
}

/** Ширина скругления края подушки, см. */
const POCKET_ROUND_CM = 1.6
/** Насколько дальше от переда отстоит край у входа, см (доля толщины подушки). */
const OPENING_LIFT_SHARE = 0.8
/** Тень проёма у входа и тень у пришитых краёв: глубина и ширина полосы, см. */
const OPENING_SHADE = 0.5
const OPENING_SHADE_CM = 1.2
const SEWN_SHADE = 0.18
const SEWN_SHADE_CM = 0.7
/** Запас вокруг контуров, где ещё есть тень, см. */
const SHADOW_MARGIN_CM = 2

/** Плавный рост от 0 к 1 на отрезке [0, width]. */
function smooth(value: number, width: number): number {
  const t = Math.min(Math.max(value / width, 0), 1)
  return t * t * (3 - 2 * t)
}

/** Сдвиг наружу и доля света точки переда point для кармана с контуром outline. */
export function pocketShape(
  outline: PocketOutline,
  point: PatternPoint,
  puffCm: number,
): { push: number; shade: number } {
  const { distance, side } = outlineDistance(outline, point)
  const opening = outline.openings.includes(side)
  if (distance < 0) {
    const puff = puffCm * smooth(-distance, POCKET_ROUND_CM)
    // У входа край кармана не пришит и чуть отходит от переда.
    const lift = opening
      ? puffCm * OPENING_LIFT_SHARE * (1 - smooth(-distance, POCKET_ROUND_CM * 2))
      : 0
    return { push: puff + lift, shade: 1 }
  }
  const depth = opening ? OPENING_SHADE : SEWN_SHADE
  const width = opening ? OPENING_SHADE_CM : SEWN_SHADE_CM
  return { push: 0, shade: 1 - depth * (1 - smooth(distance, width)) }
}

/** Полоса расстояний от края, где лежат карманы и их тени, см. */
function pocketZone(spec: PocketSpec): [number, number] {
  const distances = spec.outlines.flatMap((outline) => outline.points.map((point) => point[1]))
  return [Math.min(...distances) - SHADOW_MARGIN_CM, Math.max(...distances) + SHADOW_MARGIN_CM]
}

/** Сдвиг и свет точки от всех карманов вещи: берётся ближайший карман. */
function shapeAt(spec: PocketSpec, point: PatternPoint) {
  let best = { push: 0, shade: 1, distance: Number.POSITIVE_INFINITY }
  for (const outline of spec.outlines) {
    const { distance } = outlineDistance(outline, point)
    if (distance < best.distance) best = { ...pocketShape(outline, point, spec.puffCm), distance }
  }
  return best
}

/**
 * Перед с объёмными карманами spec: вершины решётки туловища сдвинуты наружу по нормали,
 * цвет у краёв затенён, нормали пересчитаны. Координаты выкройки вершины — как у строчки:
 * расстояние от края по столбцу и сдвиг от середины переда по окружности.
 */
export function puffPockets(mesh: MeshData, spec: PocketSpec): MeshData {
  const layout = mesh.layout
  const open = spec.edge === 'bottom' ? layout?.openBottom : layout?.openTop
  if (!layout || !open) return mesh
  const { rows, columns, firstRow, lastRow } = layout
  const canvas = patternCanvas(mesh, layout, spec.edge)
  const paths = columnPaths(mesh)
  const [near, far] = pocketZone(spec)
  const positions = mesh.positions.slice()
  const colors = mesh.colors.slice()
  const { from, to } = partRows(layout)
  const edgeRow = spec.edge === 'bottom' ? firstRow : lastRow
  for (let row = from; row <= to; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const vertex = row * columns + column
      const distance = Math.abs(
        (paths[vertex] as number) - (paths[edgeRow * columns + column] as number),
      )
      if (distance < near || distance > far) continue
      // Сдвиг от середины переда; столбцы за спиной далеко от карманов.
      const offset = (column - canvas.front) * canvas.spacing(distance)
      const { push, shade } = shapeAt(spec, [offset, distance])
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
