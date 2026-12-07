// Нейтральное тело манекена: без сосков и без рельефа в паху, как у магазинного манекена.
// - Соски: вокруг каждого по кольцу кожи подбирается гладкая поверхность (многочлен второй
//   степени z(x, y)), и вершины внутри кольца сдвигаются по глубине к ней. Форма груди
//   сохраняется, исчезает только бугорок соска.
// - Пах: сглаживание Лапласа — вершины несколько раз сдвигаются к среднему своих соседей.
// Вес плавно спадает к краю области, поэтому шва на коже нет. Чистые функции без three.js.
import { solveLinear } from './faceSmoothing'
import type { FittedHuman } from './humanFit'
import { PART, type HumanModel } from './humanModel'

type Vec3 = [number, number, number]

/**
 * Область вокруг соска (см): полностью гладко до inner, плавный переход до outer; кольцо
 * для подбора поверхности — от fitFrom до outer.
 */
const NIPPLE_REGION = { inner: 2.2, outer: 4.5, fitFrom: 2.6, searchCm: 8, minSideCm: 2 } as const
/**
 * Область паха спереди (см): по ширине от середины, вниз от промежности и вверх от неё,
 * с полосой плавного перехода.
 */
const CROTCH_REGION = { halfWidth: 8, below: 4, above: 12, fade: 4 } as const
/** Сколько раз сдвинуть вершины к соседям и на какую долю за проход. */
const SMOOTHING_PASSES = 120
const SMOOTHING_STEP = 0.5

/** Плавная ступенька 0..1 между edge0 и edge1. */
function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.min(Math.max((value - edge0) / (edge1 - edge0), 0), 1)
  return t * t * (3 - 2 * t)
}

/** Координаты вершины. */
function vertexAt(positions: Float32Array, vertex: number): Vec3 {
  return [
    positions[vertex * 3] as number,
    positions[vertex * 3 + 1] as number,
    positions[vertex * 3 + 2] as number,
  ]
}

/** Соседи каждой вершины по рёбрам треугольников. */
export function vertexNeighbours(indices: ArrayLike<number>, count: number): number[][] {
  const neighbours = Array.from({ length: count }, () => new Set<number>())
  for (let i = 0; i < indices.length; i += 3) {
    const corners = [indices[i], indices[i + 1], indices[i + 2]] as number[]
    for (let k = 0; k < 3; k += 1) {
      const a = corners[k] as number
      const b = corners[(k + 1) % 3] as number
      neighbours[a]?.add(b)
      neighbours[b]?.add(a)
    }
  }
  return neighbours.map((set) => [...set])
}

/**
 * Кончики сосков: на каждой стороне груди самая выступающая вперёд вершина туловища у
 * уровня обхвата груди.
 */
export function nippleTips(model: HumanModel, fitted: FittedHuman): Vec3[] {
  const chestY = fitted.zoneY.chest
  const tips: (Vec3 | null)[] = [null, null]
  for (let vertex = 0; vertex < model.vertexCount; vertex += 1) {
    if (model.parts[vertex] !== PART.torso) continue
    const point = vertexAt(fitted.positions, vertex)
    if (Math.abs(point[1] - chestY) > NIPPLE_REGION.searchCm) continue
    if (Math.abs(point[0]) < NIPPLE_REGION.minSideCm) continue
    const side = point[0] > 0 ? 0 : 1
    const best = tips[side]
    if (!best || point[2] > best[2]) tips[side] = point
  }
  return tips.filter((tip): tip is Vec3 => tip !== null)
}

/** Нижняя точка промежности: самая низкая вершина туловища у средней линии. */
function crotchPoint(model: HumanModel, positions: Float32Array): Vec3 {
  let lowest: Vec3 = [0, Infinity, 0]
  for (let vertex = 0; vertex < model.vertexCount; vertex += 1) {
    if (model.parts[vertex] !== PART.torso) continue
    const point = vertexAt(positions, vertex)
    if (Math.abs(point[0]) < 2 && point[1] < lowest[1]) lowest = point
  }
  return lowest
}

/** Вес сглаживания паха: передняя часть таза около промежности. */
function crotchWeight(point: Vec3, crotch: Vec3): number {
  if (point[2] < crotch[2]) return 0
  const { halfWidth, below, above, fade } = CROTCH_REGION
  const across = 1 - smoothstep(halfWidth, halfWidth + fade, Math.abs(point[0]))
  const up = point[1] - crotch[1]
  const along = smoothstep(-below - fade, -below, up) * (1 - smoothstep(above, above + fade, up))
  return across * along
}

/**
 * Вес сглаживания паха по вершинам туловища. Бёдра не трогаются: их вершины у промежности
 * при сглаживании сходятся в складки, которые видны тёмными полосами.
 */
export function crotchWeights(model: HumanModel, positions: Float32Array): Float32Array {
  const crotch = crotchPoint(model, positions)
  const weights = new Float32Array(model.vertexCount)
  for (let vertex = 0; vertex < model.vertexCount; vertex += 1) {
    if (model.parts[vertex] !== PART.torso) continue
    weights[vertex] = crotchWeight(vertexAt(positions, vertex), crotch)
  }
  return weights
}

/** Слагаемые поверхности второй степени по смещению от кончика соска. */
function surfaceTerms(dx: number, dy: number): number[] {
  return [1, dx, dy, dx * dx, dx * dy, dy * dy]
}

/** Вершины туловища спереди у кончика соска с расстоянием до него. */
function nippleNeighbourhood(
  model: HumanModel,
  positions: Float32Array,
  tip: Vec3,
): { vertex: number; distance: number }[] {
  const result: { vertex: number; distance: number }[] = []
  for (let vertex = 0; vertex < model.vertexCount; vertex += 1) {
    if (model.parts[vertex] !== PART.torso) continue
    const point = vertexAt(positions, vertex)
    // Только передняя сторона груди: подмышка и спина в том же радиусе не трогаются.
    if (point[2] < tip[2] - NIPPLE_REGION.outer) continue
    const distance = Math.hypot(point[0] - tip[0], point[1] - tip[1], point[2] - tip[2])
    if (distance < NIPPLE_REGION.outer) result.push({ vertex, distance })
  }
  return result
}

/**
 * Заглаживает один сосок: подбирает z(x, y) по кольцу кожи вокруг него методом наименьших
 * квадратов и сдвигает вершины внутри кольца по глубине к этой поверхности.
 */
export function flattenNipple(model: HumanModel, positions: Float32Array, tip: Vec3): void {
  const around = nippleNeighbourhood(model, positions, tip)
  const size = 6
  const matrix = Array.from({ length: size }, () => new Array<number>(size).fill(0))
  const right = new Array<number>(size).fill(0)
  let samples = 0
  for (const { vertex, distance } of around) {
    if (distance < NIPPLE_REGION.fitFrom) continue
    const [x, y, z] = vertexAt(positions, vertex)
    const terms = surfaceTerms(x - tip[0], y - tip[1])
    for (let row = 0; row < size; row += 1) {
      right[row] = (right[row] as number) + (terms[row] as number) * z
      for (let column = 0; column < size; column += 1) {
        const cell = matrix[row] as number[]
        cell[column] = (cell[column] as number) + (terms[row] as number) * (terms[column] as number)
      }
    }
    samples += 1
  }
  // Слишком мало точек кольца (необычная сетка) — сосок не трогаем, а не ломаем грудь.
  if (samples < size * 2) return
  const coefficients = solveLinear(matrix, right)
  for (const { vertex, distance } of around) {
    const weight = 1 - smoothstep(NIPPLE_REGION.inner, NIPPLE_REGION.outer, distance)
    if (weight <= 0) continue
    const [x, y, z] = vertexAt(positions, vertex)
    const terms = surfaceTerms(x - tip[0], y - tip[1])
    const surface = terms.reduce(
      (sum, term, index) => sum + term * (coefficients[index] as number),
      0,
    )
    positions[vertex * 3 + 2] = z + weight * (surface - z)
  }
}

/** Сглаживание Лапласа на месте для вершин с весом больше нуля. */
function laplacianSmooth(model: HumanModel, positions: Float32Array, weights: Float32Array): void {
  const active: number[] = []
  weights.forEach((weight, vertex) => {
    if (weight > 0) active.push(vertex)
  })
  if (active.length === 0) return
  const neighbours = vertexNeighbours(model.indices, model.vertexCount)
  const next = new Float32Array(active.length * 3)
  for (let pass = 0; pass < SMOOTHING_PASSES; pass += 1) {
    active.forEach((vertex, slot) => {
      const around = neighbours[vertex] ?? []
      const step = SMOOTHING_STEP * (weights[vertex] as number)
      for (let axis = 0; axis < 3; axis += 1) {
        const own = positions[vertex * 3 + axis] as number
        let sum = 0
        for (const other of around) sum += positions[other * 3 + axis] as number
        const average = around.length > 0 ? sum / around.length : own
        next[slot * 3 + axis] = own + step * (average - own)
      }
    })
    // Новые координаты записываются после прохода, чтобы порядок вершин не влиял на итог.
    active.forEach((vertex, slot) =>
      positions.set(next.subarray(slot * 3, slot * 3 + 3), vertex * 3),
    )
  }
}

/**
 * Убирает соски и рельеф паха подогнанного тела на месте (вершины после fitHuman, см).
 * Остальное тело не меняется.
 */
export function smoothModestyAreas(model: HumanModel, fitted: FittedHuman): void {
  for (const tip of nippleTips(model, fitted)) flattenNipple(model, fitted.positions, tip)
  laplacianSmooth(model, fitted.positions, crotchWeights(model, fitted.positions))
}
