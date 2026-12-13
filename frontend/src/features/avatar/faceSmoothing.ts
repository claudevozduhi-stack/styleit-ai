// Лицо манекена: гладкая голова без черт лица, как у магазинного манекена. Нос, губы,
// глазницы и брови «заглаживаются»: по переднему рельефу лица (видимая поверхность, если
// смотреть спереди) подбирается гладкий многочлен, и каждая вершина лица сдвигается вперёд
// или назад на разницу между ним и исходным рельефом. Сдвиг одинаков для всех вершин одной
// точки лица, поэтому внутренние полости (рот, глазницы) остаются позади поверхности и не
// проступают наружу. Уши, затылок и линия челюсти не меняются. Чистые функции без three.js.
import { faceDetail, sculptRelief } from './faceSculpt'
import { PART, jointPosition, type HumanModel } from './humanModel'

type Vec3 = [number, number, number]

/**
 * Границы области лица в долях расстояния между центрами глаз (≈6 см): от бровей до
 * подбородка — полностью гладко, дальше плавный переход к нетронутой голове.
 */
const FACE_REGION = {
  /** Выше линии глаз: лоб над бровями. */
  top: 0.7,
  topFade: 0.45,
  /** Ниже линии глаз: под губами, над подбородком. */
  bottom: 1.35,
  bottomFade: 0.5,
  /** В стороны от середины лица: до скул. */
  side: 0.8,
  sideFade: 0.4,
  /**
   * Вглубь от передней поверхности лица: полости рта и глазниц сдвигаются вместе с ней,
   * а затылок в том же столбце — нет.
   */
  depth: 0.9,
  depthFade: 0.4,
} as const
/** Глубина под рельефом, с которой вершина считается скрытой, и зазор для неё, см. */
const HIDDEN_DEPTH_CM = 0.01
const HIDDEN_GAP_CM = 1.5
/** Проходы сдвига к гладкому рельефу. */
const SMOOTHING_PASSES = 3
/** Шаг сетки рельефа, см. */
const CELL_CM = 0.25
/** Запас сетки рельефа вокруг области лица (доля расстояния между глазами). */
const GRID_MARGIN = 0.5

/** Плавная ступенька 0..1 между edge0 и edge1. */
function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.min(Math.max((value - edge0) / (edge1 - edge0), 0), 1)
  return t * t * (3 - 2 * t)
}

/** Доля «внутри»: 1 до границы, плавно до 0 за полосой перехода. */
function inside(distance: number, limit: number, fade: number): number {
  return 1 - smoothstep(limit, limit + fade, distance)
}

/** Система координат лица: середина между глазами и расстояние между ними (см). */
export interface FaceFrame {
  middle: Vec3
  gap: number
}

/** Середина между центрами глаз и расстояние между ними по суставам MakeHuman. */
export function faceFrame(model: HumanModel, positions: Float32Array): FaceFrame {
  const left = jointPosition(model, positions, 'l-eye') as Vec3
  const right = jointPosition(model, positions, 'r-eye') as Vec3
  return {
    middle: [(left[0] + right[0]) / 2, (left[1] + right[1]) / 2, (left[2] + right[2]) / 2],
    gap: Math.hypot(left[0] - right[0], left[1] - right[1], left[2] - right[2]),
  }
}

/**
 * Подвижность точки лица (0..1): x, y — смещение от середины между глазами, depth — глубина
 * под передней поверхностью лица, всё в долях расстояния между глазами. 1 в середине лица,
 * 0 за полосой перехода.
 */
export function faceWeight(x: number, y: number, depth: number): number {
  const region = FACE_REGION
  return (
    inside(Math.max(y, 0), region.top, region.topFade) *
    inside(Math.max(-y, 0), region.bottom, region.bottomFade) *
    inside(Math.abs(x), region.side, region.sideFade) *
    inside(Math.max(depth, 0), region.depth, region.depthFade)
  )
}

/** Рельеф лица на сетке: самая передняя точка головы над каждой клеткой (или −∞). */
export interface ReliefGrid {
  originX: number
  originY: number
  columns: number
  rows: number
  cell: number
  depth: Float64Array
}

/** Пустая сетка рельефа вокруг области лица. */
function emptyGrid(frame: FaceFrame): ReliefGrid {
  const region = FACE_REGION
  const halfWidth = (region.side + region.sideFade + GRID_MARGIN) * frame.gap
  const above = (region.top + region.topFade + GRID_MARGIN) * frame.gap
  const below = (region.bottom + region.bottomFade + GRID_MARGIN) * frame.gap
  const columns = Math.ceil((2 * halfWidth) / CELL_CM) + 1
  const rows = Math.ceil((above + below) / CELL_CM) + 1
  return {
    originX: frame.middle[0] - halfWidth,
    originY: frame.middle[1] - below,
    columns,
    rows,
    cell: CELL_CM,
    depth: new Float64Array(columns * rows).fill(-Infinity),
  }
}

/** Вписывает треугольник в сетку: в каждой накрытой клетке — наибольшая глубина (z). */
export function rasterizeTriangle(grid: ReliefGrid, corners: readonly Vec3[]): void {
  const [a, b, c] = corners.map((corner): Vec3 => [
    (corner[0] - grid.originX) / grid.cell,
    (corner[1] - grid.originY) / grid.cell,
    corner[2],
  ]) as [Vec3, Vec3, Vec3]
  const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
  if (Math.abs(area) < 1e-9) return
  const fromColumn = Math.max(Math.ceil(Math.min(a[0], b[0], c[0])), 0)
  const toColumn = Math.min(Math.floor(Math.max(a[0], b[0], c[0])), grid.columns - 1)
  const fromRow = Math.max(Math.ceil(Math.min(a[1], b[1], c[1])), 0)
  const toRow = Math.min(Math.floor(Math.max(a[1], b[1], c[1])), grid.rows - 1)
  for (let row = fromRow; row <= toRow; row += 1) {
    for (let column = fromColumn; column <= toColumn; column += 1) {
      // Барицентрические координаты клетки в треугольнике.
      const u = ((b[0] - column) * (c[1] - row) - (c[0] - column) * (b[1] - row)) / area
      const v = ((c[0] - column) * (a[1] - row) - (a[0] - column) * (c[1] - row)) / area
      const w = 1 - u - v
      if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue
      const z = u * a[2] + v * b[2] + w * c[2]
      const index = row * grid.columns + column
      if (z > (grid.depth[index] as number)) grid.depth[index] = z
    }
  }
}

/** Рельеф головы спереди: самая передняя точка треугольников головы над каждой клеткой. */
export function frontRelief(
  model: HumanModel,
  positions: Float32Array,
  frame: FaceFrame,
): ReliefGrid {
  const grid = emptyGrid(frame)
  const corner = (vertex: number): Vec3 => [
    positions[vertex * 3] as number,
    positions[vertex * 3 + 1] as number,
    positions[vertex * 3 + 2] as number,
  ]
  for (let triangle = 0; triangle < model.indices.length; triangle += 3) {
    const vertices = [0, 1, 2].map((offset) => model.indices[triangle + offset] as number)
    if (vertices.some((vertex) => model.parts[vertex] !== PART.head)) continue
    rasterizeTriangle(grid, vertices.map(corner))
  }
  return grid
}

/** Члены многочлена рельефа: до 2-й степени поперёк лица и до 4-й — вдоль. */
function reliefTerms(x: number, y: number): number[] {
  return [1, x, y, x * x, x * y, y * y, x * x * y, y * y * y, x * x * y * y, y * y * y * y]
}

/** Решает систему A·c = b методом Гаусса с выбором главного элемента (A — n×n по строкам). */
export function solveLinear(matrix: number[][], right: number[]): number[] {
  const size = right.length
  const rows = matrix.map((row, index) => [...row, right[index] as number])
  for (let pivot = 0; pivot < size; pivot += 1) {
    let best = pivot
    for (let row = pivot + 1; row < size; row += 1) {
      if (Math.abs(rows[row]?.[pivot] as number) > Math.abs(rows[best]?.[pivot] as number)) {
        best = row
      }
    }
    ;[rows[pivot], rows[best]] = [rows[best] as number[], rows[pivot] as number[]]
    const lead = rows[pivot] as number[]
    if (Math.abs(lead[pivot] as number) < 1e-12) throw new Error('Вырожденная система рельефа')
    for (let row = pivot + 1; row < size; row += 1) {
      const current = rows[row] as number[]
      const factor = (current[pivot] as number) / (lead[pivot] as number)
      for (let column = pivot; column <= size; column += 1) {
        current[column] = (current[column] as number) - factor * (lead[column] as number)
      }
    }
  }
  const solution = new Array<number>(size).fill(0)
  for (let row = size - 1; row >= 0; row -= 1) {
    const current = rows[row] as number[]
    let sum = current[size] as number
    for (let column = row + 1; column < size; column += 1) {
      sum -= (current[column] as number) * (solution[column] as number)
    }
    solution[row] = sum / (current[row] as number)
  }
  return solution
}

/**
 * Гладкий рельеф лица: многочлен по координатам лица (в долях расстояния между глазами),
 * подобранный методом наименьших квадратов по рельефу в области лица с весом подвижности.
 * Нос и губы входят в подбор и дают лишь мягкую выпуклость посередине, как у манекена.
 */
export interface SmoothRelief {
  /** Глубина (z, см) гладкого рельефа в точке (x, y) в сантиметрах тела. */
  depth(x: number, y: number): number
  /** Наклон: производные глубины по x и y. */
  slope(x: number, y: number): [number, number]
}

/** Подбирает гладкий рельеф по сетке рельефа лица. */
export function fitRelief(grid: ReliefGrid, frame: FaceFrame): SmoothRelief {
  const size = reliefTerms(0, 0).length
  const normal = Array.from({ length: size }, () => new Array<number>(size).fill(0))
  const right = new Array<number>(size).fill(0)
  for (let row = 0; row < grid.rows; row += 1) {
    for (let column = 0; column < grid.columns; column += 1) {
      const depth = grid.depth[row * grid.columns + column] as number
      if (!Number.isFinite(depth)) continue
      const x = (grid.originX + column * grid.cell - frame.middle[0]) / frame.gap
      const y = (grid.originY + row * grid.cell - frame.middle[1]) / frame.gap
      const weight = faceWeight(x, y, 0)
      if (weight <= 0) continue
      const terms = reliefTerms(x, y)
      const target = (depth - frame.middle[2]) / frame.gap
      terms.forEach((term, i) => {
        right[i] = (right[i] as number) + weight * term * target
        terms.forEach((other, j) => {
          const line = normal[i] as number[]
          line[j] = (line[j] as number) + weight * term * other
        })
      })
    }
  }
  const coefficients = solveLinear(normal, right)
  const local = (x: number, y: number) => [
    (x - frame.middle[0]) / frame.gap,
    (y - frame.middle[1]) / frame.gap,
  ]
  const evaluate = (u: number, v: number) =>
    reliefTerms(u, v).reduce((sum, term, i) => sum + term * (coefficients[i] as number), 0)
  const step = 1e-3
  return {
    depth: (x, y) => {
      const [u, v] = local(x, y) as [number, number]
      return frame.middle[2] + frame.gap * evaluate(u, v)
    },
    slope: (x, y) => {
      const [u, v] = local(x, y) as [number, number]
      // Производные в долях расстояния между глазами безразмерны и совпадают с dz/dx в см.
      return [
        (evaluate(u + step, v) - evaluate(u - step, v)) / (2 * step),
        (evaluate(u, v + step) - evaluate(u, v - step)) / (2 * step),
      ]
    },
  }
}

/** Глубина рельефа в точке (билинейно); null, если рядом есть пустая клетка. */
export function sampleGrid(grid: ReliefGrid, x: number, y: number): number | null {
  const column = (x - grid.originX) / grid.cell
  const row = (y - grid.originY) / grid.cell
  const left = Math.floor(column)
  const bottom = Math.floor(row)
  if (left < 0 || bottom < 0 || left + 1 >= grid.columns || bottom + 1 >= grid.rows) return null
  const at = (c: number, r: number) => grid.depth[r * grid.columns + c] as number
  const corners = [
    at(left, bottom),
    at(left + 1, bottom),
    at(left, bottom + 1),
    at(left + 1, bottom + 1),
  ]
  if (corners.some((value) => !Number.isFinite(value))) return null
  const [a, b, c, d] = corners as [number, number, number, number]
  const u = column - left
  const v = row - bottom
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v
}

/**
 * Гладкое лицо для сетки: подвижность каждой вершины (0..1) и нормали гладкого рельефа.
 * Под гладкой поверхностью остаются сложенные внутрь нос, губы и веки, поэтому нормали и
 * затенение впадин на лице берутся от гладкого рельефа, а не от треугольников.
 */
export interface FaceSurface {
  weights: Float32Array
  normals: Float32Array
}

/**
 * Сдвигает вершины лица по глубине на разницу между гладким и текущим рельефом над ними,
 * с подвижностью weights. Сетка рельефа грубее тонких век и губ, поэтому рельеф над вершиной
 * считается не ниже её самой; скрытые под ним вершины уходят глубже на hiddenGap (см).
 */
function shiftToward(
  model: HumanModel,
  positions: Float32Array,
  frame: FaceFrame,
  smooth: SmoothRelief,
  weights: Float32Array,
  hiddenGap: number,
): void {
  const relief = frontRelief(model, positions, frame)
  weights.forEach((weight, vertex) => {
    if (weight <= 0) return
    const x = positions[vertex * 3] as number
    const y = positions[vertex * 3 + 1] as number
    const z = positions[vertex * 3 + 2] as number
    const sampled = sampleGrid(relief, x, y)
    if (sampled === null) return
    const surface = Math.max(sampled, z)
    // Вершины под поверхностью (внутренняя сторона губ и век) уходят глубже на зазор,
    // иначе они почти совпадают с ней по глубине и проступают тёмной рябью.
    const hidden = surface - z > HIDDEN_DEPTH_CM ? hiddenGap : 0
    positions[vertex * 3 + 2] = z + weight * (smooth.depth(x, y) - surface - hidden)
  })
}

/**
 * Подвижность вершин лица по исходной сетке: по положению на лице и глубине под передней
 * поверхностью (полости рта и глазниц двигаются вместе с ней, затылок — нет).
 */
function vertexWeights(
  model: HumanModel,
  positions: Float32Array,
  frame: FaceFrame,
  relief: ReliefGrid,
): Float32Array {
  const weights = new Float32Array(model.vertexCount)
  for (let vertex = 0; vertex < model.vertexCount; vertex += 1) {
    if (model.parts[vertex] !== PART.head) continue
    const x = positions[vertex * 3] as number
    const y = positions[vertex * 3 + 1] as number
    const z = positions[vertex * 3 + 2] as number
    const sampled = sampleGrid(relief, x, y)
    if (sampled === null) continue
    weights[vertex] = faceWeight(
      (x - frame.middle[0]) / frame.gap,
      (y - frame.middle[1]) / frame.gap,
      (Math.max(sampled, z) - z) / frame.gap,
    )
  }
  return weights
}

/**
 * Заглаживает лицо подогнанного тела на месте (вершины после fitHuman, в см): каждая вершина
 * лица сдвигается по глубине к гладкому рельефу. Несколько проходов: после первого в щелях
 * век могут остаться неглубокие ямки, следующие проходы дотягивают их до поверхности.
 */
export function smoothFace(model: HumanModel, positions: Float32Array): FaceSurface {
  const frame = faceFrame(model, positions)
  const relief = frontRelief(model, positions, frame)
  // Гладкий рельеф с выпрямленным профилем и мягкими чертами манекена (avatar/faceSculpt.ts).
  const polynomial = fitRelief(relief, frame)
  const smooth = sculptRelief(polynomial, frame, faceDetail(relief, polynomial))
  const weights = vertexWeights(model, positions, frame, relief)
  for (let pass = 0; pass < SMOOTHING_PASSES; pass += 1) {
    // Зазор для скрытых вершин — только в первом проходе, дальше они уже позади.
    shiftToward(model, positions, frame, smooth, weights, pass === 0 ? HIDDEN_GAP_CM : 0)
  }
  const normals = new Float32Array(model.vertexCount * 3)
  weights.forEach((weight, vertex) => {
    if (weight <= 0) return
    const [slopeX, slopeY] = smooth.slope(
      positions[vertex * 3] as number,
      positions[vertex * 3 + 1] as number,
    )
    const length = Math.hypot(slopeX, slopeY, 1)
    normals.set([-slopeX / length, -slopeY / length, 1 / length], vertex * 3)
  })
  return { weights, normals }
}
