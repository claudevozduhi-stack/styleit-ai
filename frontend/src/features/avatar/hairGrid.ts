// Общие кирпичики волос: решётка точек (столбцы — пряди, строки — от корня к кончику),
// превращение её в сетку с нормалями, оттенками и направлением прядей, шум и сглаживание.
// Чистые функции без three.js.
import type { Vec3 } from './hairFrame'
import { vertexNormals } from './humanMesh'

/** Сетка волос: как у тела, плюс направление прядей в вершинах (для блика вдоль волос). */
export interface HairMeshData {
  positions: Float32Array
  normals: Float32Array
  /** Множитель цвета волос (корни темнее, пряди чуть различаются), линейный 0..1. */
  shades: Float32Array
  /** Единичное направление пряди (от корня к кончику) и 1 — формат tangent three.js. */
  tangents: Float32Array
  indices: Uint32Array
}

/** Плавная ступенька 0..1. */
export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(Math.max((x - edge0) / (edge1 - edge0), 0), 1)
  return t * t * (3 - 2 * t)
}

/** Детерминированный шум 0..1 по целому числу: одинаковая причёска при каждом показе. */
export function hash(value: number): number {
  const x = Math.sin(value * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

/** Сетка-решётка: вершины столбцами, треугольники между соседними столбцами и строками. */
export interface Grid {
  points: Vec3[]
  shades: number[]
  columns: number
  rows: number
  wrap: boolean
}

/** Направление пряди в вершине: к следующей строке решётки (у последней — от предыдущей). */
function gridTangents(grid: Grid): Float32Array {
  const result = new Float32Array(grid.points.length * 4)
  for (let column = 0; column < grid.columns; column += 1) {
    for (let row = 0; row < grid.rows; row += 1) {
      const index = column * grid.rows + row
      const from = grid.points[row < grid.rows - 1 ? index : index - 1] as Vec3
      const to = grid.points[row < grid.rows - 1 ? index + 1 : index] as Vec3
      const d: Vec3 = [to[0] - from[0], to[1] - from[1], to[2] - from[2]]
      const length = Math.hypot(...d) || 1
      result.set([d[0] / length, d[1] / length, d[2] / length, 1], index * 4)
    }
  }
  return result
}

/** Треугольники решётки. */
function gridIndices(grid: Grid): number[] {
  const indices: number[] = []
  const columnPairs = grid.wrap ? grid.columns : grid.columns - 1
  for (let column = 0; column < columnPairs; column += 1) {
    const next = (column + 1) % grid.columns
    for (let row = 0; row < grid.rows - 1; row += 1) {
      const a = column * grid.rows + row
      const b = next * grid.rows + row
      indices.push(a, a + 1, b, b, a + 1, b + 1)
    }
  }
  return indices
}

/** Решётка → сетка с нормалями, оттенками и направлением прядей. */
export function gridMesh(grid: Grid): HairMeshData {
  const positions = Float32Array.from(grid.points.flat())
  const indices = Uint32Array.from(gridIndices(grid))
  return {
    positions,
    normals: vertexNormals(positions, indices, grid.points.length),
    shades: Float32Array.from(grid.shades),
    tangents: gridTangents(grid),
    indices,
  }
}
