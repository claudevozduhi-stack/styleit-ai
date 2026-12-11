// Шаговый шов брюк. Низ туловищной детали брюк закрыт куполом (см. loft.ts), но круглый
// купол между ног выглядит «мешочком» и повторяет рельеф паха. У настоящих брюк две
// половины сшиты шаговым швом спереди назад: между ног ткань сходится узким клином, перёд
// ровный. Здесь кольца купола сжимаются по ширине (x) быстрее, чем по глубине (z), и
// купол становится гребнем вдоль шва. Чистые функции без three.js.
import { gridNormals, smoothNormalsVertically } from '../avatar/loftGrid'
import { partRows, type MeshData } from '../avatar/loft'

/**
 * Какая доля глубины кольца остаётся у шва: 1 — гребень на всю глубину таза, 0 — круглый
 * купол как раньше. Чуть меньше единицы, чтобы шов скруглялся спереди и сзади.
 */
export const SEAM_DEPTH_KEEP = 0.7
/** Насколько уже купола становится клин по ширине (доля от ширины купола). */
export const SEAM_WIDTH_SHARE = 0.6
/** Доля высоты купола, на которую шов опускается ниже края детали: шов не провисает. */
export const SEAM_DROP_SHARE = 0.3

/** Центр кольца решётки и его средний радиус по ширине (x) и глубине (z). */
function ringShape(
  positions: Float32Array,
  row: number,
  columns: number,
): { centerX: number; centerZ: number; width: number; depth: number } {
  const around = columns - 1
  let centerX = 0
  let centerZ = 0
  for (let k = 0; k < around; k += 1) {
    centerX += positions[(row * columns + k) * 3] as number
    centerZ += positions[(row * columns + k) * 3 + 2] as number
  }
  centerX /= around
  centerZ /= around
  let width = 0
  let depth = 0
  for (let k = 0; k < around; k += 1) {
    width += Math.abs((positions[(row * columns + k) * 3] as number) - centerX)
    depth += Math.abs((positions[(row * columns + k) * 3 + 2] as number) - centerZ)
  }
  return { centerX, centerZ, width: width / around, depth: depth / around }
}

/**
 * Превращает купол низа туловищной детали брюк в гребень шагового шва. Кольца купола —
 * строки решётки ниже firstRow; у каждого своя доля радиуса от края детали (share).
 * Ширина сжимается ещё на SEAM_WIDTH_SHARE, глубина возвращается почти к глубине края.
 * Деталь без купола снизу возвращается без изменений.
 */
export function pinchCrotchSeam(mesh: MeshData): MeshData {
  const layout = mesh.layout
  if (!layout || layout.openBottom || layout.firstRow === 0) return mesh
  const { columns, firstRow, rows } = layout
  const positions = mesh.positions.slice()
  const edge = ringShape(positions, firstRow, columns)
  const edgeY = positions[firstRow * columns * 3 + 1] as number
  for (let row = 0; row < firstRow; row += 1) {
    const ring = ringShape(positions, row, columns)
    const share = edge.depth > 0 ? Math.min(ring.depth / edge.depth, 1) : 1
    // Глубина кольца: от доли купола (share) к почти полной глубине края.
    const depthScale = share > 0 ? (SEAM_DEPTH_KEEP + (1 - SEAM_DEPTH_KEEP) * share) / share : 1
    // Ниже по куполу — сильнее клин: у края детали ширина не меняется.
    const widthScale = 1 - (1 - SEAM_WIDTH_SHARE) * (1 - share)
    for (let k = 0; k < columns; k += 1) {
      const offset = (row * columns + k) * 3
      const x = positions[offset] as number
      const z = positions[offset + 2] as number
      positions[offset] = ring.centerX + (x - ring.centerX) * widthScale
      positions[offset + 1] = edgeY + ((positions[offset + 1] as number) - edgeY) * SEAM_DROP_SHARE
      positions[offset + 2] = ring.centerZ + (z - ring.centerZ) * depthScale
    }
  }
  const gridCount = rows * columns * 3
  // Центр нижней крышки (первая вершина после решётки) поднимается вместе с куполом.
  if (positions.length > gridCount) {
    const centerY = positions[gridCount + 1] as number
    positions[gridCount + 1] = edgeY + (centerY - edgeY) * SEAM_DROP_SHARE
  }
  const normals = mesh.normals.slice()
  const raw = gridNormals(Array.from(positions.subarray(0, gridCount)), rows, columns - 1)
  normals.set(smoothNormalsVertically(raw, rows, columns, undefined, partRows(layout)))
  return { ...mesh, positions, normals }
}
