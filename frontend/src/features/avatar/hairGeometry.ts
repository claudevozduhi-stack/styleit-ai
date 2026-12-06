// Общий формат сетки причёски и сборка её частей. Чистые функции без three.js.
import { vertexNormals } from './humanMesh'
import type { Vec3 } from './hairFrame'

/** Сетка причёски (или её части), координаты в сантиметрах. */
export interface HairMeshData {
  positions: Float32Array
  normals: Float32Array
  /**
   * Направление прядей по вершинам, четыре числа (x, y, z, w = 1): по нему шейдер
   * вытягивает блик поперёк прядей и рисует волоски.
   */
  tangents: Float32Array
  /**
   * Расстояние до края волос вдоль пряди (см): у линии роста и у кончиков — около нуля.
   * По нему шейдер делает край неровным, прядками, а не обрезанным по треугольникам.
   */
  edge: Float32Array
  /**
   * Доля света по вершинам (0..1): внутренняя сторона прядей и кромка в тени волос сверху,
   * поэтому темнее и почти без блика.
   */
  shade: Float32Array
  indices: Uint32Array
}

/** Нормировать вектор; нулевой остаётся нулевым. */
export function normalize(vector: Vec3): Vec3 {
  const length = Math.hypot(vector[0], vector[1], vector[2])
  return length > 1e-9 ? [vector[0] / length, vector[1] / length, vector[2] / length] : [0, 0, 0]
}

/**
 * Направление пряди в точке: желаемое направление flow без составляющей вдоль нормали
 * (прядь лежит на поверхности). Если flow почти совпал с нормалью — «вниз» по поверхности.
 */
export function surfaceFlow(flow: Vec3, normal: Vec3): Vec3 {
  const along = flow[0] * normal[0] + flow[1] * normal[1] + flow[2] * normal[2]
  const projected = normalize([
    flow[0] - along * normal[0],
    flow[1] - along * normal[1],
    flow[2] - along * normal[2],
  ])
  if (projected[0] !== 0 || projected[1] !== 0 || projected[2] !== 0) return projected
  return normalize([normal[1] * normal[0], normal[1] * normal[1] - 1, normal[1] * normal[2]])
}

/**
 * Сетка-решётка по рядам точек: rows[i][j] — ряд i, столбец j. Треугольники обходятся так,
 * чтобы лицевая сторона смотрела по outward(точка). edge — расстояние до края по точке,
 * flow — направление пряди по ряду и столбцу.
 */
export function gridPiece(
  rows: Vec3[][],
  edge: (row: number, column: number) => number,
  flow: (row: number, column: number) => Vec3,
  outward: (point: Vec3) => Vec3,
  shade = 1,
): HairMeshData {
  const rowCount = rows.length
  const columnCount = (rows[0] as Vec3[]).length
  const positions = new Float32Array(rows.flatMap((row) => row.flatMap((point) => point)))
  const indices: number[] = []
  for (let row = 0; row < rowCount - 1; row += 1) {
    for (let column = 0; column < columnCount - 1; column += 1) {
      const a = row * columnCount + column
      const b = a + 1
      const c = a + columnCount
      const d = c + 1
      indices.push(a, c, b, b, c, d)
    }
  }
  const piece = finishPiece(positions, Uint32Array.from(indices), (vertex) => {
    const row = Math.floor(vertex / columnCount)
    return {
      edge: edge(row, vertex % columnCount),
      flow: flow(row, vertex % columnCount),
      shade,
    }
  })
  return orientOutward(piece, outward)
}

/** Нормали, направления прядей и края по вершинам для готовых положений и треугольников. */
export function finishPiece(
  positions: Float32Array,
  indices: Uint32Array,
  vertexInfo: (vertex: number) => { edge: number; flow: Vec3; shade: number },
): HairMeshData {
  const count = positions.length / 3
  const normals = vertexNormals(positions, indices, count)
  const tangents = new Float32Array(count * 4)
  const edge = new Float32Array(count)
  const shade = new Float32Array(count)
  for (let vertex = 0; vertex < count; vertex += 1) {
    const info = vertexInfo(vertex)
    shade[vertex] = info.shade
    const normal = Array.from(normals.subarray(vertex * 3, vertex * 3 + 3)) as Vec3
    tangents.set([...surfaceFlow(info.flow, normal), 1], vertex * 4)
    edge[vertex] = info.edge
  }
  return { positions, normals, tangents, edge, shade, indices }
}

/**
 * Разворачивает треугольники, если большинство нормалей смотрит внутрь (против outward):
 * так лицевая сторона любой части оказывается снаружи без ручного подбора обхода.
 */
function orientOutward(piece: HairMeshData, outward: (point: Vec3) => Vec3): HairMeshData {
  let agreement = 0
  for (let vertex = 0; vertex < piece.positions.length / 3; vertex += 1) {
    const point = Array.from(piece.positions.subarray(vertex * 3, vertex * 3 + 3)) as Vec3
    const direction = outward(point)
    const normal = piece.normals.subarray(vertex * 3, vertex * 3 + 3)
    agreement += Math.sign(
      direction[0] * (normal[0] as number) +
        direction[1] * (normal[1] as number) +
        direction[2] * (normal[2] as number),
    )
  }
  if (agreement >= 0) return piece
  const indices = piece.indices.slice()
  for (let corner = 0; corner < indices.length; corner += 3) {
    const second = indices[corner + 1] as number
    indices[corner + 1] = indices[corner + 2] as number
    indices[corner + 2] = second
  }
  return { ...piece, normals: piece.normals.map((value) => -value), indices }
}

/** Склеивает части в одну сетку (один вызов отрисовки). */
export function mergePieces(pieces: HairMeshData[]): HairMeshData {
  const total = pieces.reduce((sum, piece) => sum + piece.positions.length / 3, 0)
  const indexTotal = pieces.reduce((sum, piece) => sum + piece.indices.length, 0)
  const result: HairMeshData = {
    positions: new Float32Array(total * 3),
    normals: new Float32Array(total * 3),
    tangents: new Float32Array(total * 4),
    edge: new Float32Array(total),
    shade: new Float32Array(total),
    indices: new Uint32Array(indexTotal),
  }
  let vertexOffset = 0
  let indexOffset = 0
  for (const piece of pieces) {
    result.positions.set(piece.positions, vertexOffset * 3)
    result.normals.set(piece.normals, vertexOffset * 3)
    result.tangents.set(piece.tangents, vertexOffset * 4)
    result.edge.set(piece.edge, vertexOffset)
    result.shade.set(piece.shade, vertexOffset)
    result.indices.set(
      piece.indices.map((index) => index + vertexOffset),
      indexOffset,
    )
    vertexOffset += piece.positions.length / 3
    indexOffset += piece.indices.length
  }
  return result
}
