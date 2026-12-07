// Стык штанин с туловищной частью брюк на готовых сетках. Туловищная часть внизу
// закругляется внутрь куполом шагового шва, а ткань на ней отодвинута от выпуклостей тела,
// поэтому её край выходит за верх штанин уступом, похожим на подол шорт. Здесь верх каждой
// штанины у края туловищной части выпускается наружу до этого края (плюс толщина ткани):
// край уходит под штанину. Выше края штанина снова уходит под туловищную часть. Только
// наружу. Чистые функции без three.js.
import { gridNormals, smoothNormalsVertically } from '../avatar/loftGrid'
import { partRows, type MeshData } from '../avatar/loft'
import { convexHull, radialProfile, type Point2 } from '../avatar/meshSlice'

/** Насколько штанина у края выходит за туловищную часть, см. */
export const JOIN_GAP_CM = 0.25
/** Высота, на которой штанина плавно выходит к краю снизу, см. */
const JOIN_BELOW_CM = 6
/** Высота над краем, где штанина снова уходит под туловищную часть, см. */
const JOIN_ABOVE_CM = 1.2
/** Высота полосы туловищной части над краем, по которой берётся её контур, см. */
const EDGE_BAND_CM = 1.5
/** Направлений в контуре края. */
const SEGMENTS = 96

/** Плавная ступенька 0..1. */
function smoothstep(t: number): number {
  const clamped = Math.min(Math.max(t, 0), 1)
  return clamped * clamped * (3 - 2 * clamped)
}

/** Вес выпуска штанины на высоте y: растёт к краю снизу и сходит на нет над краем. */
export function joinWeight(y: number, edgeY: number): number {
  if (y <= edgeY) return smoothstep((y - (edgeY - JOIN_BELOW_CM)) / JOIN_BELOW_CM)
  return 1 - smoothstep((y - edgeY) / JOIN_ABOVE_CM)
}

/** Высота края туловищной части (её нижнее кольцо без купола) и точки полосы над ним. */
function torsoEdge(torso: MeshData): { edgeY: number; points: Point2[] } | null {
  const layout = torso.layout
  if (!layout) return null
  const { columns, firstRow, lastRow } = layout
  let sum = 0
  for (let column = 0; column < columns - 1; column += 1)
    sum += torso.positions[(firstRow * columns + column) * 3 + 1] as number
  const edgeY = sum / (columns - 1)
  const points: Point2[] = []
  for (let row = firstRow; row <= lastRow; row += 1) {
    const y = torso.positions[row * columns * 3 + 1] as number
    if (y > edgeY + EDGE_BAND_CM) break
    for (let column = 0; column < columns - 1; column += 1) {
      const vertex = row * columns + column
      points.push([
        torso.positions[vertex * 3] as number,
        torso.positions[vertex * 3 + 2] as number,
      ])
    }
  }
  return { edgeY, points }
}

/** Радиус контура radii (по SEGMENTS направлениям) в направлении angle. */
function profileAt(radii: number[], angle: number): number {
  const position = ((((angle / (2 * Math.PI)) % 1) + 1) % 1) * SEGMENTS
  const index = Math.floor(position)
  const first = radii[index % SEGMENTS] as number
  return first + ((radii[(index + 1) % SEGMENTS] as number) - first) * (position - index)
}

/**
 * Штанина leg, верх которой у края туловищной части torso выпущен до её контура: на
 * своей стороне (по знаку x центра штанины) край туловищной части лежит под штаниной.
 */
export function coverTorsoEdge(leg: MeshData, torso: MeshData): MeshData {
  const layout = leg.layout
  const edge = torsoEdge(torso)
  if (!layout || !edge) return leg
  const { rows, columns } = layout
  const positions = leg.positions.slice()
  let changed = false
  for (let row = 0; row < rows; row += 1) {
    let x = 0
    let y = 0
    let z = 0
    for (let column = 0; column < columns - 1; column += 1) {
      x += positions[(row * columns + column) * 3] as number
      y += positions[(row * columns + column) * 3 + 1] as number
      z += positions[(row * columns + column) * 3 + 2] as number
    }
    const center: Point2 = [x / (columns - 1), z / (columns - 1)]
    const weight = joinWeight(y / (columns - 1), edge.edgeY)
    if (weight <= 0) continue
    const side = Math.sign(center[0]) || 1
    const cover = edge.points.filter((point) => point[0] * side >= 0)
    if (cover.length < 3) continue
    const ring: Point2[] = []
    for (let column = 0; column < columns - 1; column += 1) {
      const vertex = row * columns + column
      ring.push([positions[vertex * 3] as number, positions[vertex * 3 + 2] as number])
    }
    const radii = radialProfile(convexHull([...ring, ...cover]), center, SEGMENTS)
    for (let column = 0; column < columns; column += 1) {
      const vertex = row * columns + column
      const dx = (positions[vertex * 3] as number) - center[0]
      const dz = (positions[vertex * 3 + 2] as number) - center[1]
      const radius = Math.hypot(dx, dz)
      if (radius === 0) continue
      const target = profileAt(radii, Math.atan2(dz, dx)) + JOIN_GAP_CM
      if (target <= radius) continue
      const scale = (radius + (target - radius) * weight) / radius
      positions[vertex * 3] = center[0] + dx * scale
      positions[vertex * 3 + 2] = center[1] + dz * scale
      changed = true
    }
  }
  if (!changed) return leg
  const normals = leg.normals.slice()
  const raw = gridNormals(Array.from(positions.subarray(0, rows * columns * 3)), rows, columns - 1)
  normals.set(smoothNormalsVertically(raw, rows, columns, undefined, partRows(layout)))
  return { ...leg, positions, normals }
}
