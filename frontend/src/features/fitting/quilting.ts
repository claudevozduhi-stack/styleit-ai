// Стёжка пуховика: ткань прострочена поперечными строчками, а между ними наполнитель
// надувает её «подушками». Сетка детали сдвигается наружу по нормали на высоту подушки,
// у строчки — вглубь, и там же ткань темнее (свет в ложбину попадает хуже). Каналы идут
// поперёк детали: на туловище — горизонтально, на рукаве — кольцами вокруг руки.
import { gridNormals, smoothNormalsVertically } from '../avatar/loftGrid'
import { partRows, type MeshData } from '../avatar/loft'

/** Стёжка: шаг каналов между строчками и высота подушки, см. */
export interface QuiltSpec {
  channelCm: number
  puffCm: number
}

/** Обычный пуховик и лёгкий (тонкий утеплитель, узкие каналы). */
export const QUILT: Record<'regular' | 'light', QuiltSpec> = {
  regular: { channelCm: 9, puffCm: 1.3 },
  light: { channelCm: 6, puffCm: 0.8 },
}

/** Насколько темнее ткань в ложбине строчки. */
const SEAM_SHADE = 0.4
/** «Полнота» подушки: меньше 1 — плоский верх и резкая ложбина у строчки. */
const PUFF_FULLNESS = 0.55
/** На каком расстоянии от открытого края (манжета, подол) подушка набирает высоту, см. */
const EDGE_RAMP_CM = 3
/** Немного сглаживания нормалей: без полос между кольцами, но подушки остаются. */
const NORMAL_PASSES = 2

/** Стёжка вещи по названию: пуховик, стёганая куртка; null — гладкая ткань. */
export function quiltFor(title = ''): QuiltSpec | null {
  if (!/стёган|стеган|пухов|quilt|puffer/i.test(title)) return null
  return /лёгк|легк|light/i.test(title) ? QUILT.light : QUILT.regular
}

/** Высота подушки (0..1) в доле t канала: 0 и 1 — строчки, 0,5 — середина. */
export function puffProfile(t: number): number {
  const phase = t - Math.floor(t)
  return Math.sin(Math.PI * phase) ** PUFF_FULLNESS
}

/** Плавный рост 0 → 1 на отрезке [0, width]. */
function ramp(value: number, width: number): number {
  const t = Math.min(Math.max(value / width, 0), 1)
  return t * t * (3 - 2 * t)
}

/**
 * Путь по поверхности вдоль каждого столбца решётки от нижнего кольца, см: по нему
 * идут строчки, поэтому они повторяют провисание подола и изгиб рукава.
 */
export function columnPaths(mesh: MeshData): Float32Array {
  const { rows, columns } = mesh.layout as NonNullable<MeshData['layout']>
  const paths = new Float32Array(rows * columns)
  for (let column = 0; column < columns; column += 1) {
    for (let row = 1; row < rows; row += 1) {
      const a = ((row - 1) * columns + column) * 3
      const b = (row * columns + column) * 3
      const step = Math.hypot(
        (mesh.positions[a] as number) - (mesh.positions[b] as number),
        (mesh.positions[a + 1] as number) - (mesh.positions[b + 1] as number),
        (mesh.positions[a + 2] as number) - (mesh.positions[b + 2] as number),
      )
      paths[row * columns + column] = (paths[(row - 1) * columns + column] as number) + step
    }
  }
  return paths
}

/**
 * Стёганая деталь: вершины решётки сдвинуты наружу по нормали на высоту подушки, в
 * ложбинах строчек цвет темнее; нормали пересчитаны по новой форме. Первая строчка —
 * на половине канала от низа детали; у открытых краёв подушка сходит на нет (манжета
 * и подол стянуты). Крышки и купола вне решётки не меняются.
 */
export function quiltMesh(mesh: MeshData, spec: QuiltSpec): MeshData {
  const layout = mesh.layout
  if (!layout) return mesh
  const { rows, columns, firstRow, lastRow } = layout
  const paths = columnPaths(mesh)
  const positions = mesh.positions.slice()
  const colors = mesh.colors.slice()
  for (let column = 0; column < columns; column += 1) {
    const start = paths[firstRow * columns + column] as number
    const end = paths[lastRow * columns + column] as number
    for (let row = 0; row < rows; row += 1) {
      const vertex = row * columns + column
      const along = (paths[vertex] as number) - start
      const edge =
        (layout.openBottom ? ramp(along, EDGE_RAMP_CM) : 1) *
        (layout.openTop ? ramp(end - start - along, EDGE_RAMP_CM) : 1)
      const puff = puffProfile(along / spec.channelCm + 0.5)
      const lift = spec.puffCm * puff * edge
      for (let axis = 0; axis < 3; axis += 1) {
        positions[vertex * 3 + axis] =
          (positions[vertex * 3 + axis] as number) +
          (mesh.normals[vertex * 3 + axis] as number) * lift
        colors[vertex * 3 + axis] =
          (colors[vertex * 3 + axis] as number) * (1 - SEAM_SHADE * (1 - puff) ** 3 * edge)
      }
    }
  }
  const gridPositions = Array.from(positions.subarray(0, rows * columns * 3))
  const normals = mesh.normals.slice()
  normals.set(
    smoothNormalsVertically(
      gridNormals(gridPositions, rows, columns - 1),
      rows,
      columns,
      NORMAL_PASSES,
      partRows(layout),
    ),
  )
  return { ...mesh, positions, colors, normals }
}
