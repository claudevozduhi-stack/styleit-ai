// Ткань юбки, платья и длинной куртки ниже бёдер висит, а не облепляет тело: после
// отодвигания от скана ткань выталкивается наружу на выпуклостях (лобок, ягодицы), а сразу
// под ними снова подходит к телу — получается уступ с тенью поперёк подола. Здесь контур
// каждого столбца ниже бёдер сужается вниз не круче HANG_SLOPE: ткань спадает с самой
// выпуклой точки отвесно. Только наружу, поэтому в тело ткань не уходит. Без новых вершин.
// Чистые функции без three.js.
import { gridNormals, smoothNormalsVertically } from '../avatar/loftGrid'
import { partRows, type MeshData } from '../avatar/loft'

/** Насколько ткань может подходить к оси на см высоты ниже бёдер, см/см. */
export const HANG_SLOPE = 0.12

/** Центр кольца row в плане (без дубля шва): x, z. */
function ringCenter(positions: Float32Array, row: number, columns: number): [number, number] {
  let x = 0
  let z = 0
  for (let column = 0; column < columns - 1; column += 1) {
    x += positions[(row * columns + column) * 3] as number
    z += positions[(row * columns + column) * 3 + 2] as number
  }
  return [x / (columns - 1), z / (columns - 1)]
}

/** Отодвигает вершину от центра по горизонтали так, чтобы её радиус стал radius. */
function setRadius(
  positions: Float32Array,
  vertex: number,
  center: [number, number],
  scale: number,
) {
  const x = positions[vertex * 3] as number
  const z = positions[vertex * 3 + 2] as number
  positions[vertex * 3] = center[0] + (x - center[0]) * scale
  positions[vertex * 3 + 2] = center[1] + (z - center[1]) * scale
}

/**
 * Туловищная деталь с подолом, висящим от линии бёдер hipsY: ниже неё радиус каждого
 * столбца не меньше радиуса кольца выше минус HANG_SLOPE на разницу высот. Подгиб под
 * краем подола расширяется вместе с краем.
 */
export function hangBelowHips(mesh: MeshData, hipsY: number): MeshData {
  const layout = mesh.layout
  if (!layout || !layout.openBottom) return mesh
  const { rows, columns, firstRow, lastRow } = layout
  const positions = mesh.positions.slice()
  const centers = Array.from({ length: rows }, (_, row) => ringCenter(positions, row, columns))
  const radiusAt = (row: number, column: number) => {
    const vertex = row * columns + column
    const center = centers[row] as [number, number]
    return Math.hypot(
      (positions[vertex * 3] as number) - center[0],
      (positions[vertex * 3 + 2] as number) - center[1],
    )
  }
  for (let column = 0; column < columns; column += 1) {
    for (let row = lastRow - 1; row >= firstRow; row -= 1) {
      const y = positions[(row * columns + column) * 3 + 1] as number
      if (y >= hipsY) continue
      const aboveY = positions[((row + 1) * columns + column) * 3 + 1] as number
      const radius = radiusAt(row, column)
      const floor = radiusAt(row + 1, column) - HANG_SLOPE * Math.max(aboveY - y, 0)
      if (radius <= 0 || floor <= radius) continue
      const scale = floor / radius
      setRadius(positions, row * columns + column, centers[row] as [number, number], scale)
      // Подгиб под краем подола расширяется так же, как край.
      if (row === firstRow)
        for (let fold = 0; fold < firstRow; fold += 1)
          setRadius(positions, fold * columns + column, centers[fold] as [number, number], scale)
    }
  }
  const normals = mesh.normals.slice()
  const raw = gridNormals(Array.from(positions.subarray(0, rows * columns * 3)), rows, columns - 1)
  normals.set(smoothNormalsVertically(raw, rows, columns, undefined, partRows(layout)))
  return { ...mesh, positions, normals }
}
