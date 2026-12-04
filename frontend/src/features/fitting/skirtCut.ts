// Крой юбки и платья по названию товара: плиссе, воланы по низу, асимметричный подол и
// шлица сзади. Меняет готовую сетку туловищной детали (после того как ткань отодвинута
// от тела): складки плиссе и воланы только выходят наружу, подол поднимается по самой
// поверхности, шлица — открытая полоса в середине спинки. Без новых вершин.
import { gridNormals, smoothNormalsVertically } from '../avatar/loftGrid'
import { partRows, type MeshData } from '../avatar/loft'
import type { Landmarks } from '../avatar/sections'
import type { Category } from '../../types/catalog'
import { columnPaths } from './quilting'

/** Детали кроя юбки или платья; всё необязательно. */
export interface SkirtCut {
  pleats: boolean
  /** Число ярусов воланов по низу: 0 — нет. */
  flounces: number
  asymmetric: boolean
  slit: boolean
}

/** Плиссе: глубина складки у подола, см, и на какой длине от бёдер она набирается. */
const PLEAT_DEPTH_CM = 1.4
const PLEAT_RAMP_CM = 14
/** Насколько темнее внутренний сгиб складки плиссе. */
const PLEAT_SHADE = 0.3
/** Волан: высота яруса, насколько расклёшен его низ, число волн и их глубина, см. */
const FLOUNCE_CM = 12
const FLOUNCE_FLARE_CM = 4
const FLOUNCE_WAVES = 22
const FLOUNCE_WAVE_CM = 1.2
/** Шов волана: ступенька наружу и полоса тени под ней. */
const FLOUNCE_STEP_CM = 0.35
const FLOUNCE_SEAM_SHADE = 0.35
/** Асимметрия: насколько короче высокая сторона подола и до какой высоты сжимается ткань. */
const ASYMMETRY_CM = 18
const ASYMMETRY_ZONE_CM = 40
/** Сторона, где подол выше всего: спереди слева (угол от +X к +Z). */
const ASYMMETRY_HIGH_ANGLE = Math.PI / 4
/** Шлица: высота от подола и ширина раскрытия внизу, см. */
const SLIT_CM = 16
const SLIT_OPEN_CM = 2.5

/** Категории, у которых есть подол юбки. */
const SKIRTED: ReadonlySet<Category> = new Set(['skirt', 'dress'])

/** Детали кроя по категории и названию; null — обычная гладкая юбка (или не юбка). */
export function skirtCutFor(category: Category, title = ''): SkirtCut | null {
  if (!SKIRTED.has(category)) return null
  const cut: SkirtCut = {
    pleats: /плисс|гофре|pleat/i.test(title),
    flounces: /волан|оборк|ruffle|flounce/i.test(title)
      ? /воланами|оборками|ярус|ruffles|flounces/i.test(title)
        ? 2
        : 1
      : 0,
    asymmetric: /асимметр|asymmetr/i.test(title),
    slit: /шлиц|разрез|slit/i.test(title),
  }
  return cut.pleats || cut.flounces > 0 || cut.asymmetric || cut.slit ? cut : null
}

/** Плавный рост от 0 (value ≤ 0) к 1 (value ≥ width). */
function ramp(value: number, width: number): number {
  const t = Math.min(Math.max(value / width, 0), 1)
  return t * t * (3 - 2 * t)
}

/** Решётка детали: размеры, путь вдоль столбцов и центры колец. */
interface Grid {
  rows: number
  columns: number
  firstRow: number
  paths: Float32Array
}

/** Вектор вершины. */
function at(array: Float32Array, vertex: number): [number, number, number] {
  return [
    array[vertex * 3] as number,
    array[vertex * 3 + 1] as number,
    array[vertex * 3 + 2] as number,
  ]
}

/** Центр кольца (без дубля шва). */
function ringCenter(positions: Float32Array, row: number, columns: number) {
  const center = [0, 0, 0]
  for (let column = 0; column < columns - 1; column += 1) {
    const point = at(positions, row * columns + column)
    for (let axis = 0; axis < 3; axis += 1) center[axis] = center[axis]! + point[axis]!
  }
  return center.map((value) => value / (columns - 1)) as [number, number, number]
}

/** Единичный горизонтальный вектор от центра кольца к вершине. */
function outward(positions: Float32Array, vertex: number, center: [number, number, number]) {
  const [x, , z] = at(positions, vertex)
  const dx = x - center[0]
  const dz = z - center[2]
  const length = Math.hypot(dx, dz) || 1
  return [dx / length, 0, dz / length] as const
}

/** Угол столбца в плане (от +X к +Z) по вершине края. */
function columnAngle(positions: Float32Array, grid: Grid, column: number): number {
  const center = ringCenter(positions, grid.firstRow, grid.columns)
  const [x, , z] = at(positions, grid.firstRow * grid.columns + column)
  return Math.atan2(z - center[2], x - center[0])
}

/**
 * Поднимает подол на raise(column) см по самой поверхности: вершины нижних
 * ASYMMETRY_ZONE_CM столбца сжимаются вверх (ткань не уходит с поверхности). Подгиб под
 * краем сдвигается вместе с краем.
 */
function liftHem(mesh: MeshData, grid: Grid, raise: (column: number) => number): Float32Array {
  const { rows, columns, firstRow, paths } = grid
  const source = mesh.positions
  const positions = source.slice()
  for (let column = 0; column < columns; column += 1) {
    const lift = raise(column)
    if (lift <= 0) continue
    const start = paths[firstRow * columns + column] as number
    // Точка на исходной поверхности на расстоянии distance от края по столбцу.
    const pointAt = (distance: number) => {
      for (let row = firstRow + 1; row < rows; row += 1) {
        const reach = (paths[row * columns + column] as number) - start
        if (reach < distance && row < rows - 1) continue
        const previous = (paths[(row - 1) * columns + column] as number) - start
        const t = Math.min(Math.max((distance - previous) / (reach - previous || 1), 0), 1)
        const a = at(source, (row - 1) * columns + column)
        const b = at(source, row * columns + column)
        return a.map((value, axis) => value + (b[axis]! - value) * t)
      }
      return at(source, (rows - 1) * columns + column)
    }
    for (let row = firstRow; row < rows; row += 1) {
      const distance = (paths[row * columns + column] as number) - start
      if (distance >= ASYMMETRY_ZONE_CM) break
      const moved = pointAt(lift + (distance * (ASYMMETRY_ZONE_CM - lift)) / ASYMMETRY_ZONE_CM)
      positions.set(moved, (row * columns + column) * 3)
    }
    // Подгиб (кольца под краем) едет вместе с краем.
    const edge = at(source, firstRow * columns + column)
    const shift = [0, 1, 2].map(
      (axis) => positions[(firstRow * columns + column) * 3 + axis]! - edge[axis]!,
    )
    for (let row = 0; row < firstRow; row += 1)
      for (let axis = 0; axis < 3; axis += 1)
        positions[(row * columns + column) * 3 + axis] =
          source[(row * columns + column) * 3 + axis]! + shift[axis]!
  }
  return positions
}

/** Сдвиг наружу и доля света вершины на расстоянии distance от подола (воланы, плиссе). */
interface Shape {
  push: number
  shade: number
}

/** Плиссе: через столбец — гребень складки наружу, между ними — внутренний сгиб темнее. */
export function pleatShape(column: number, depth: number): Shape {
  const ridge = column % 2 === 0
  return { push: ridge ? depth : 0, shade: ridge ? 1 : 1 - PLEAT_SHADE * (depth / PLEAT_DEPTH_CM) }
}

/**
 * Воланы: ярусы высотой FLOUNCE_CM снизу вверх. Низ яруса расклёшен и идёт мелкими
 * волнами, весь ярус чуть выступает над тканью выше него, у шва сверху — тень.
 */
export function flounceShape(distance: number, angle: number, tiers: number): Shape {
  const tier = Math.floor(distance / FLOUNCE_CM)
  if (tier < 0 || tier >= tiers) return { push: 0, shade: 1 }
  const local = distance - tier * FLOUNCE_CM
  const fall = 1 - local / FLOUNCE_CM
  const wave = 0.5 + 0.5 * Math.sin(FLOUNCE_WAVES * angle + tier * 1.7)
  const push = FLOUNCE_STEP_CM + FLOUNCE_FLARE_CM * fall ** 1.5 + FLOUNCE_WAVE_CM * fall * wave
  const seam = 1 - FLOUNCE_SEAM_SHADE * ramp(local - (FLOUNCE_CM - 1.5), 1.5)
  return { push, shade: seam * (1 - 0.15 * fall * (1 - wave)) }
}

/** Столбец середины спинки (ближайший к −Z). */
function backColumn(positions: Float32Array, grid: Grid): number {
  let best = 0
  let bestGap = Number.POSITIVE_INFINITY
  for (let column = 0; column < grid.columns - 1; column += 1) {
    const angle = columnAngle(positions, grid, column)
    const gap = Math.abs(Math.atan2(Math.sin(angle + Math.PI / 2), Math.cos(angle + Math.PI / 2)))
    if (gap < bestGap) {
      bestGap = gap
      best = column
    }
  }
  return best
}

/** Сдвигает вершину на vector, умноженный на amount. */
function nudge(positions: Float32Array, vertex: number, vector: readonly number[], amount: number) {
  for (let axis = 0; axis < 3; axis += 1)
    positions[vertex * 3 + axis] = positions[vertex * 3 + axis]! + vector[axis]! * amount
}

/**
 * Шлица: полоса треугольников между столбцом середины спинки и соседним убрана на
 * SLIT_CM от подола, края полосы чуть разведены (внизу шире). Возвращает индексы и
 * описание разреза для подгиба изнутри.
 */
function openSlit(mesh: MeshData, grid: Grid, positions: Float32Array) {
  const { columns, firstRow, paths } = grid
  const segments = columns - 1
  const column = backColumn(positions, grid)
  const start = paths[firstRow * columns + column] as number
  let rows = firstRow
  while (rows < grid.rows - 1 && (paths[rows * columns + column] as number) - start < SLIT_CM)
    rows += 1
  const kept: number[] = []
  const gridQuads = (grid.rows - 1) * segments
  for (let quad = 0; quad * 6 < mesh.indices.length; quad += 1) {
    const inSlit =
      quad < gridQuads && quad % segments === column && Math.floor(quad / segments) < rows
    if (!inSlit) kept.push(...mesh.indices.subarray(quad * 6, quad * 6 + 6))
  }
  for (let row = 0; row < rows; row += 1) {
    const left = row * columns + column
    const right = row * columns + ((column + 1) % segments)
    const a = at(positions, left)
    const b = at(positions, right)
    const length = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1
    const across = [(b[0] - a[0]) / length, (b[1] - a[1]) / length, (b[2] - a[2]) / length]
    const distance = Math.max((paths[row * columns + column] as number) - start, 0)
    const open = (SLIT_OPEN_CM / 2) * (1 - Math.min(distance / SLIT_CM, 1))
    nudge(positions, left, across, -open)
    nudge(positions, right, across, open)
    // Дубль шва развёртки (последний столбец) повторяет первый.
    if (column === 0) nudge(positions, row * columns + segments, across, -open)
    if ((column + 1) % segments === 0) nudge(positions, row * columns + segments, across, open)
  }
  return { indices: new Uint32Array(kept), slit: { column, rows } }
}

/**
 * Туловищная деталь юбки или платья с деталями кроя cut. Плиссе и воланы — от бёдер
 * вниз (у платья верх гладкий), подол поднят на высокой стороне, шлица — сзади.
 */
export function cutSkirt(mesh: MeshData, cut: SkirtCut, landmarks: Landmarks): MeshData {
  const layout = mesh.layout
  if (!layout || !layout.openBottom) return mesh
  const base: Grid = { ...layout, paths: columnPaths(mesh) }
  const positions = cut.asymmetric
    ? liftHem(mesh, base, (column) => {
        const angle = columnAngle(mesh.positions, base, column)
        return ASYMMETRY_CM * (0.5 + 0.5 * Math.cos(angle - ASYMMETRY_HIGH_ANGLE))
      })
    : mesh.positions.slice()
  const grid: Grid = { ...base, paths: columnPaths({ ...mesh, positions }) }
  const colors = mesh.colors.slice()
  const { rows, columns, firstRow, paths } = grid
  for (let row = 0; row < rows; row += 1) {
    const center = ringCenter(positions, row, columns)
    for (let column = 0; column < columns; column += 1) {
      const vertex = row * columns + column
      const y = positions[vertex * 3 + 1] as number
      const distance = Math.max(
        (paths[vertex] as number) - (paths[firstRow * columns + column] as number),
        0,
      )
      const angle = columnAngle(positions, grid, column % (columns - 1))
      const pleat = cut.pleats
        ? pleatShape(column, PLEAT_DEPTH_CM * ramp(landmarks.hipsY - y, PLEAT_RAMP_CM))
        : { push: 0, shade: 1 }
      const flounce = flounceShape(distance, angle, cut.flounces)
      nudge(positions, vertex, outward(positions, vertex, center), pleat.push + flounce.push)
      for (let channel = 0; channel < 3; channel += 1)
        colors[vertex * 3 + channel] = colors[vertex * 3 + channel]! * pleat.shade * flounce.shade
    }
  }
  const slit = cut.slit ? openSlit(mesh, grid, positions) : null
  const gridPositions = Array.from(positions.subarray(0, rows * columns * 3))
  const normals = mesh.normals.slice()
  const raw = gridNormals(gridPositions, rows, columns - 1)
  normals.set(smoothNormalsVertically(raw, rows, columns, undefined, partRows(layout)))
  return {
    ...mesh,
    positions,
    colors,
    normals,
    ...(slit ? { indices: slit.indices, slit: slit.slit } : {}),
  }
}
