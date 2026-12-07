// Сетка анатомического тела для сцены: только вершины тела (без центров суставов),
// сглаженные нормали, мягкое затенение впадин (замена ambient occlusion) и области кожи
// для шейдера. Чистые функции без three.js.
import type { FaceSurface } from './faceSmoothing'
import type { MeshData, Rgb } from './loft'
import type { HumanModel } from './humanModel'
import { NO_UNDERWEAR_CM } from './underwear'

/** Нормали вершин: сумма нормалей прилегающих треугольников (с весом по площади). */
export function vertexNormals(
  positions: Float32Array,
  indices: Uint32Array,
  vertexCount: number,
): Float32Array {
  const normals = new Float32Array(vertexCount * 3)
  for (let corner = 0; corner < indices.length; corner += 3) {
    const [a, b, c] = [0, 1, 2].map((offset) => (indices[corner + offset] as number) * 3) as [
      number,
      number,
      number,
    ]
    const ab = [0, 1, 2].map(
      (axis) => (positions[b + axis] as number) - (positions[a + axis] as number),
    )
    const ac = [0, 1, 2].map(
      (axis) => (positions[c + axis] as number) - (positions[a + axis] as number),
    )
    // Векторное произведение не нормируется: так большие треугольники весят больше.
    const cross = [
      (ab[1] as number) * (ac[2] as number) - (ab[2] as number) * (ac[1] as number),
      (ab[2] as number) * (ac[0] as number) - (ab[0] as number) * (ac[2] as number),
      (ab[0] as number) * (ac[1] as number) - (ab[1] as number) * (ac[0] as number),
    ]
    for (const vertex of [a, b, c]) {
      for (let axis = 0; axis < 3; axis += 1) {
        normals[vertex + axis] = (normals[vertex + axis] as number) + (cross[axis] as number)
      }
    }
  }
  for (let vertex = 0; vertex < vertexCount * 3; vertex += 3) {
    const length = Math.hypot(
      normals[vertex] as number,
      normals[vertex + 1] as number,
      normals[vertex + 2] as number,
    )
    if (length === 0) continue
    for (let axis = 0; axis < 3; axis += 1) {
      normals[vertex + axis] = (normals[vertex + axis] as number) / length
    }
  }
  return normals
}

/** Насколько темнеет самая глубокая впадина (подмышка, угол глаза, ноздри, ушная раковина). */
const CAVITY_DARKEN = 0.3
/** Глубина впадины (см) относительно размытой поверхности, при которой затемнение полное. */
const CAVITY_FULL_CM = 0.35
/** Сколько раз размыть оценку впадины по соседям: мелкие неровности сетки не видны. */
const CAVITY_BLUR_STEPS = 6

/** Соседи каждой вершины по рёбрам треугольников. */
function vertexNeighbours(indices: Uint32Array, count: number): number[][] {
  const result: Array<Set<number>> = Array.from({ length: count }, () => new Set<number>())
  for (let corner = 0; corner < indices.length; corner += 3) {
    const a = indices[corner] as number
    const b = indices[corner + 1] as number
    const c = indices[corner + 2] as number
    result[a]?.add(b).add(c)
    result[b]?.add(a).add(c)
    result[c]?.add(a).add(b)
  }
  return result.map((set) => [...set])
}

/** Среднее соседей для значений по stride чисел на вершину (без соседей — своё значение). */
function blurOnce(values: Float32Array, neighbours: number[][], stride: number): Float32Array {
  const result = values.slice()
  neighbours.forEach((around, vertex) => {
    if (around.length === 0) return
    for (let axis = 0; axis < stride; axis += 1) {
      let sum = 0
      for (const other of around) sum += values[other * stride + axis] as number
      result[vertex * stride + axis] = sum / around.length
    }
  })
  return result
}

/** Глубина выпуклости (см), при которой кожа розовеет полностью (кончик носа, мочка уха). */
const CONVEX_FULL_CM = 0.25

/**
 * Глубина впадины в каждой вершине (см): насколько среднее соседей лежит «над» вершиной
 * вдоль нормали. Плюс — впадина, минус — выпуклость (нос, уши, скулы, костяшки).
 */
export function surfaceDepth(
  positions: Float32Array,
  indices: Uint32Array,
  normals: Float32Array,
  count: number,
): Float32Array {
  const neighbours = vertexNeighbours(indices, count)
  const blurred = Array.from({ length: CAVITY_BLUR_STEPS }).reduce<Float32Array>(
    (values) => blurOnce(values, neighbours, 3),
    positions.slice(0, count * 3),
  )
  // Размываются координаты: разница с исходной точкой вдоль нормали — глубина впадины.
  const depth = new Float32Array(count)
  for (let vertex = 0; vertex < count; vertex += 1) {
    let along = 0
    for (let axis = 0; axis < 3; axis += 1) {
      const offset =
        (blurred[vertex * 3 + axis] as number) - (positions[vertex * 3 + axis] as number)
      along += offset * (normals[vertex * 3 + axis] as number)
    }
    depth[vertex] = along
  }
  return blurOnce(depth, neighbours, 1)
}

/**
 * Яркость вершин (0..1) по впадинам: во впадинах меньше рассеянного света, поэтому видны
 * ключицы, подмышки, углы глаз, ноздри и рельеф ушей. Дешёвая замена ambient occlusion.
 */
export function cavityShading(depth: Float32Array): Float32Array {
  return depth.map((value) => 1 - CAVITY_DARKEN * Math.min(Math.max(value / CAVITY_FULL_CM, 0), 1))
}

/**
 * Атрибут кожи для шейдера, четыре числа на вершину: доли губ и кончиков пальцев из модели,
 * выпуклость по глубине поверхности (0..1) и расстояние до края белья (см, плюс — внутри;
 * avatar/underwear.ts).
 */
export function skinAttributes(
  model: HumanModel,
  depth: Float32Array,
  underwear: Float32Array | null,
): Float32Array {
  const count = model.vertexCount
  const result = new Float32Array(count * 4)
  for (let vertex = 0; vertex < count; vertex += 1) {
    const convex = Math.min(Math.max(-(depth[vertex] as number) / CONVEX_FULL_CM, 0), 1)
    result.set(
      [
        model.skinRegions[vertex * 2] as number,
        model.skinRegions[vertex * 2 + 1] as number,
        convex,
        underwear ? (underwear[vertex] as number) : NO_UNDERWEAR_CM,
      ],
      vertex * 4,
    )
  }
  return result
}

/**
 * Гладкое лицо манекена (avatar/faceSmoothing.ts): на лице нормали берутся от гладкого
 * рельефа, а впадин и выпуклостей нет — под поверхностью сложены нос, губы и веки, и их
 * треугольники не должны давать тени и бликов. На краю лица — плавный переход по подвижности.
 */
function applyFaceSurface(face: FaceSurface, normals: Float32Array, depth: Float32Array): void {
  face.weights.forEach((weight, vertex) => {
    if (weight <= 0) return
    const blended = [0, 1, 2].map(
      (axis) =>
        (normals[vertex * 3 + axis] as number) * (1 - weight) +
        (face.normals[vertex * 3 + axis] as number) * weight,
    ) as [number, number, number]
    const length = Math.hypot(...blended) || 1
    normals.set(
      blended.map((value) => value / length),
      vertex * 3,
    )
    depth[vertex] = (depth[vertex] as number) * (1 - weight)
  })
}

/**
 * Сетка подогнанного тела; positions — вершины после fitHuman (в см, с центрами суставов).
 * color умножается на затенение впадин; в сцене это белый, а тон кожи задаёт материал,
 * чтобы смена тона не пересчитывала сетку. underwear — расстояния до края белья по
 * вершинам (avatar/underwear.ts); null — без белья (только для тестов формы тела). face —
 * гладкое лицо манекена (avatar/faceSmoothing.ts) или null — лицо как у модели.
 */
export function humanMeshData(
  model: HumanModel,
  positions: Float32Array,
  color: Rgb,
  underwear: Float32Array | null = null,
  face: FaceSurface | null = null,
): MeshData {
  const count = model.vertexCount
  const body = positions.slice(0, count * 3)
  const indices = Uint32Array.from(model.indices)
  const normals = vertexNormals(body, indices, count)
  const depth = surfaceDepth(body, indices, normals, count)
  if (face) applyFaceSurface(face, normals, depth)
  const shade = cavityShading(depth)
  const colors = new Float32Array(count * 3)
  for (let vertex = 0; vertex < count; vertex += 1) {
    const light = shade[vertex] as number
    colors.set([color[0] * light, color[1] * light, color[2] * light], vertex * 3)
  }
  return {
    positions: body,
    normals,
    colors,
    // Фактура кожи процедурная (шейдер), развёртка нужна только для единого формата сетки.
    uvs: new Float32Array(count * 2),
    indices,
    skin: skinAttributes(model, depth, underwear),
  }
}
