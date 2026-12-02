// Сетка анатомического тела для сцены: только вершины тела (без центров суставов),
// сглаженные нормали, мягкое затенение впадин и разъёмные стыки манекена.
// Чистые функции без three.js.
import type { MeshData, Rgb } from './loft'
import type { HumanModel } from './humanModel'
import { seamAttributes, seamPlanes } from './mannequinSeams'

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

/** Насколько темнеет самая глубокая впадина (подмышка, ямка над ключицей, под грудью). */
const CAVITY_DARKEN = 0.22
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

/**
 * Яркость вершин (0..1) по впадинам тела: насколько среднее соседей лежит «над» вершиной
 * вдоль нормали. Во впадинах меньше рассеянного света — так у манекена видна форма:
 * ключицы, подмышки, линия под грудью, колени. Это дешёвая замена ambient occlusion.
 */
export function cavityShading(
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
  let depth = new Float32Array(count)
  for (let vertex = 0; vertex < count; vertex += 1) {
    let along = 0
    for (let axis = 0; axis < 3; axis += 1) {
      const offset =
        (blurred[vertex * 3 + axis] as number) - (positions[vertex * 3 + axis] as number)
      along += offset * (normals[vertex * 3 + axis] as number)
    }
    depth[vertex] = along
  }
  depth = blurOnce(depth, neighbours, 1)
  return depth.map((value) => 1 - CAVITY_DARKEN * Math.min(Math.max(value / CAVITY_FULL_CM, 0), 1))
}

/**
 * Сетка подогнанного тела; positions — вершины после fitHuman (в см, с центрами суставов).
 * color умножается на затенение впадин; в сцене это белый, а цвет отделки манекена
 * задаёт материал, чтобы смена отделки не пересчитывала сетку.
 */
export function humanMeshData(model: HumanModel, positions: Float32Array, color: Rgb): MeshData {
  const count = model.vertexCount
  const body = positions.slice(0, count * 3)
  const indices = Uint32Array.from(model.indices)
  const normals = vertexNormals(body, indices, count)
  const shade = cavityShading(body, indices, normals, count)
  const colors = new Float32Array(count * 3)
  for (let vertex = 0; vertex < count; vertex += 1) {
    const light = shade[vertex] as number
    colors.set([color[0] * light, color[1] * light, color[2] * light], vertex * 3)
  }
  return {
    positions: body,
    normals,
    colors,
    // Фактуры у манекена нет, развёртка нужна только для единого формата сетки.
    uvs: new Float32Array(count * 2),
    indices,
    seams: seamAttributes(model, positions, seamPlanes(model, positions)),
  }
}
