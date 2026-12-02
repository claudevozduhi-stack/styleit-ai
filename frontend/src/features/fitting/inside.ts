// Изнанка вещи: внутрь трубы рукава, штанины или подола рассеянный свет попадает только
// через открытый край, поэтому чем глубже от края, тем темнее. Плюс сама изнанка ткани
// выглядит иначе лицевой стороны: у денима она светлая (белый уток), у трикотажа —
// чуть бледнее и матовее. Доля света считается кодом по сетке один раз при построении сцены.
import type { MeshData } from '../avatar/loft'
import type { FabricKind } from './fabric'

/** Доля света на изнанке у самого края и в глубине вещи. */
export const INSIDE_EDGE_LIGHT = 0.6
export const INSIDE_DEEP_LIGHT = 0.25
/** Доля света на изнанке у детали без открытых колец (воротник, капюшон, лацкан). */
export const INSIDE_OPEN_PIECE_LIGHT = 0.6
/**
 * Глубина спада света в радиусах края: через широкий подол юбки свет проходит глубже,
 * чем через узкую манжету рукава.
 */
const FALLOFF_RADII = 0.8

/** Как выглядит изнанка ткани: доля подмеса белого (lift) и потеря насыщенности. */
export interface ReverseLook {
  lift: number
  desaturate: number
}

/**
 * Изнанка по тканям. Деним ткут синей основой по белому утку, поэтому изнутри он бледно-
 * голубой (это видно на подвёрнутых джинсах); у кожи изнанка — светлая замша; у
 * трикотажа и шерсти — чуть бледнее лица, у гладкой ткани почти как лицо.
 */
export const REVERSE_LOOK: Record<FabricKind, ReverseLook> = {
  knit: { lift: 0.06, desaturate: 0.15 },
  woven: { lift: 0.04, desaturate: 0.1 },
  denim: { lift: 0.4, desaturate: 0.35 },
  wool: { lift: 0.05, desaturate: 0.2 },
  leather: { lift: 0.3, desaturate: 0.5 },
}

/** Доля света на изнанке на расстоянии distanceCm от открытого края радиуса radiusCm. */
export function insideLight(distanceCm: number, radiusCm: number): number {
  const falloff = Math.max(radiusCm * FALLOFF_RADII, 1)
  const t = Math.exp(-Math.max(distanceCm, 0) / falloff)
  return INSIDE_DEEP_LIGHT + (INSIDE_EDGE_LIGHT - INSIDE_DEEP_LIGHT) * t
}

/** Расстояние между двумя вершинами сетки, см. */
function distance(positions: Float32Array, a: number, b: number): number {
  return Math.hypot(
    (positions[a * 3] as number) - (positions[b * 3] as number),
    (positions[a * 3 + 1] as number) - (positions[b * 3 + 1] as number),
    (positions[a * 3 + 2] as number) - (positions[b * 3 + 2] as number),
  )
}

/** Средний радиус кольца решётки: расстояние вершин до центра кольца, см. */
export function ringRadius(positions: Float32Array, row: number, columns: number): number {
  const around = columns - 1
  const center = [0, 0, 0]
  for (let k = 0; k < around; k += 1) {
    for (let axis = 0; axis < 3; axis += 1)
      center[axis] =
        (center[axis] as number) + (positions[(row * columns + k) * 3 + axis] as number)
  }
  let sum = 0
  for (let k = 0; k < around; k += 1) {
    const offset = (row * columns + k) * 3
    sum += Math.hypot(
      (positions[offset] as number) - (center[0] as number) / around,
      (positions[offset + 1] as number) - (center[1] as number) / around,
      (positions[offset + 2] as number) - (center[2] as number) / around,
    )
  }
  return sum / around
}

/**
 * Доля света на изнанке по вершинам решётки от одного открытого края: путь по столбцу
 * от кольца края (edgeRow) в сторону step. Вершины за краем (сгиб) — у самого края.
 */
function lightFromEdge(mesh: MeshData, edgeRow: number, step: 1 | -1): Float32Array {
  const layout = mesh.layout as NonNullable<MeshData['layout']>
  const { rows, columns } = layout
  const radius = ringRadius(mesh.positions, edgeRow, columns)
  const light = new Float32Array(rows * columns).fill(INSIDE_EDGE_LIGHT)
  for (let column = 0; column < columns; column += 1) {
    let path = 0
    for (let row = edgeRow + step; row >= 0 && row < rows; row += step) {
      path += distance(mesh.positions, (row - step) * columns + column, row * columns + column)
      light[row * columns + column] = insideLight(path, radius)
    }
  }
  return light
}

/**
 * Доли света для лицевой и обратной стороны каждой вершины. У трубы-детали лицевая
 * сторона — снаружи (свет 1), изнанка темнеет вглубь от ближайшего открытого края.
 * openPiece — отдельная открытая деталь (воротник, капюшон, лацкан): её изнанку видно
 * целиком, свет приглушён ровно.
 */
export function shellCavity(mesh: MeshData, openPiece = false): Float32Array {
  const count = mesh.positions.length / 3
  const cavity = new Float32Array(count * 2).fill(1)
  const layout = mesh.layout
  const edges: Float32Array[] = []
  if (!openPiece && layout?.openBottom) edges.push(lightFromEdge(mesh, layout.firstRow, 1))
  if (!openPiece && layout?.openTop) edges.push(lightFromEdge(mesh, layout.lastRow, -1))
  for (let vertex = 0; vertex < count; vertex += 1) {
    // Вершины крышек и куполов вне решётки лежат в глубине детали.
    const fromEdges = edges.map((light) => light[vertex] ?? INSIDE_DEEP_LIGHT)
    cavity[vertex * 2 + 1] = openPiece
      ? INSIDE_OPEN_PIECE_LIGHT
      : fromEdges.length > 0
        ? Math.max(...fromEdges)
        : INSIDE_DEEP_LIGHT
  }
  return cavity
}

/** Сетка с посчитанными долями света изнанки (openPiece — см. shellCavity). */
export function withCavity(mesh: MeshData, openPiece = false): MeshData {
  return { ...mesh, cavity: shellCavity(mesh, openPiece) }
}
