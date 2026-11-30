// Сетка из прямоугольной решётки точек: для деталей, которые не являются «трубой» лофта
// (капюшон, воротник, лацканы). Нормали, развёртка для фактуры и треугольники считаются
// здесь; форму задаёт collars.ts. Чистые функции без three.js.
import type { MeshData, Rgb } from '../avatar/loft'
import { TEXTURE_UNIT_CM } from '../avatar/loftGrid'
import { length, normalize, subtract, type Vec3 } from './surfacePath'

/** Решётка точек: rows рядов (вдоль ткани от шва к краю), в каждом columns точек. */
export interface PointGrid {
  points: Vec3[][]
  /** Цвет ткани в точке (sRGB). */
  color: (row: number, column: number) => Rgb
  /** Примерное направление «наружу» от тела: по нему разворачиваются нормали. */
  outward: (row: number, column: number) => Vec3
}

/** Векторное произведение. */
function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}

/** Точка решётки с ограничением индексов краями. */
function at(points: Vec3[][], row: number, column: number): Vec3 {
  const line = points[Math.min(Math.max(row, 0), points.length - 1)] as Vec3[]
  return line[Math.min(Math.max(column, 0), line.length - 1)] as Vec3
}

/** Нормаль в узле решётки по соседям, развёрнутая наружу от тела. */
export function gridNormal(grid: PointGrid, row: number, column: number): Vec3 {
  const along = subtract(at(grid.points, row, column + 1), at(grid.points, row, column - 1))
  const down = subtract(at(grid.points, row + 1, column), at(grid.points, row - 1, column))
  const normal = normalize(cross(along, down))
  const outward = grid.outward(row, column)
  const facing = normal[0] * outward[0] + normal[1] * outward[1] + normal[2] * outward[2]
  return facing < 0 ? [-normal[0], -normal[1], -normal[2]] : normal
}

/** Накопленная длина вдоль ряда (или столбца), см: развёртка без растяжения фактуры. */
function runningLength(line: Vec3[]): number[] {
  const result = [0]
  for (let index = 1; index < line.length; index += 1) {
    const step = length(subtract(line[index] as Vec3, line[index - 1] as Vec3))
    result.push((result[index - 1] as number) + step)
  }
  return result
}

/** Вектор вершины index из плоского массива. */
function vertexOf(array: number[], index: number): Vec3 {
  return [
    array[index * 3] as number,
    array[index * 3 + 1] as number,
    array[index * 3 + 2] as number,
  ]
}

/**
 * Два треугольника клетки. Обход выбирается по нормали вершин: лицевая сторона
 * треугольника должна смотреть наружу, иначе three.js при двусторонней ткани разворачивает
 * нормаль и освещает деталь «изнутри» (белёсый отблеск вместо цвета ткани).
 */
function addQuad(
  indices: number[],
  positions: number[],
  normals: number[],
  [current, below, next, belowNext]: [number, number, number, number],
): void {
  const origin = vertexOf(positions, current)
  const face = cross(
    subtract(vertexOf(positions, below), origin),
    subtract(vertexOf(positions, next), origin),
  )
  const normal = vertexOf(normals, current)
  const outward = face[0] * normal[0] + face[1] * normal[1] + face[2] * normal[2] >= 0
  if (outward) indices.push(current, below, next, next, below, belowNext)
  else indices.push(current, next, below, next, belowNext, below)
}

/**
 * Сетка решётки: вершины, нормали, цвета, развёртка (1 = 10 см, как у лофта) и по два
 * треугольника на клетку. В layout решётка описана как кольца без замыкания: так деталь
 * можно добавить к поверхности, от которой отодвигается следующий слой одежды.
 */
export function gridMesh(grid: PointGrid): MeshData {
  const rows = grid.points.length
  const columns = grid.points[0]?.length ?? 0
  const positions: number[] = []
  const normals: number[] = []
  const colors: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const middle = Math.floor(columns / 2)
  const down = runningLength(grid.points.map((line) => line[middle] as Vec3))
  grid.points.forEach((line, row) => {
    const across = runningLength(line)
    line.forEach((point, column) => {
      positions.push(...point)
      normals.push(...gridNormal(grid, row, column))
      colors.push(...grid.color(row, column))
      uvs.push(
        (across[column] as number) / TEXTURE_UNIT_CM,
        (down[row] as number) / TEXTURE_UNIT_CM,
      )
    })
  })
  for (let row = 0; row < rows - 1; row += 1) {
    for (let column = 0; column < columns - 1; column += 1) {
      const current = row * columns + column
      const below = current + columns
      addQuad(indices, positions, normals, [current, below, current + 1, below + 1])
    }
  }
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    colors: new Float32Array(colors),
    uvs: new Float32Array(uvs),
    indices: new Uint32Array(indices),
    layout: { rows, columns, firstRow: 0, lastRow: rows - 1, openBottom: false, openTop: false },
  }
}
