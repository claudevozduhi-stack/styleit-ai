// Стык штанин с туловищной частью брюк на готовых сетках. Туловищная часть внизу
// закругляется внутрь куполом шагового шва, а ткань на ней отодвинута от выпуклостей тела,
// поэтому её край выходит за верх штанин уступом, похожим на подол шорт. Здесь верх каждой
// штанины у края туловищной части выпускается наружу до этого края (плюс толщина ткани):
// край уходит под штанину. Выше края штанина снова уходит под туловищную часть. Только
// наружу. Чистые функции без three.js.
import { gridNormals, smoothNormalsVertically } from '../avatar/loftGrid'
import { partRows, type MeshData } from '../avatar/loft'
import { convexHull, radialProfile, type Point2 } from '../avatar/meshSlice'
import type { Section } from '../avatar/sections'

/** Насколько штанина у края выходит за туловищную часть, см. */
export const JOIN_GAP_CM = 0.1
/** Высота, на которой штанина плавно выходит к краю снизу, см. */
const JOIN_BELOW_CM = 16
/**
 * Высота над краем, где штанина снова уходит под туловищную часть, см. Штанина ложится на
 * низ туловищной части полого, поэтому на стыке нет ни уступа, ни поперечной линии.
 */
export const JOIN_ABOVE_CM = 6
/** Насколько глубже контура туловищной части уходит верх штанины, см. */
const SINK_CM = 1.5
/** Шаг дополнительных сечений штанины над верхом ноги, см. */
const EXTEND_STEP_CM = 1.5

/**
 * Сечения штанины, продолженные вверх до toY копиями верхнего сечения. Нога манекена
 * кончается у шага, а штанине нужно зайти на низ туловищной части брюк: иначе стык
 * виден поперечной линией, как подол шорт поверх штанин. Над краем туловищной части
 * продолжение спрятано под ней (см. coverTorsoEdge).
 */
export function extendLegTop(sections: Section[], toY: number): Section[] {
  const top = sections[sections.length - 1]
  if (!top || top.y >= toY) return sections
  const extra: Section[] = []
  for (let y = top.y + EXTEND_STEP_CM; y < toY; y += EXTEND_STEP_CM) extra.push({ ...top, y })
  extra.push({ ...top, y: toY })
  return [...sections, ...extra]
}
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

/** Точки туловищной части в полосе высот y ± EDGE_BAND_CM / 2 (контур над краем). */
function torsoPointsAt(torso: MeshData, y: number): Point2[] {
  const layout = torso.layout
  if (!layout) return []
  const { columns, firstRow, lastRow } = layout
  const points: Point2[] = []
  for (let row = firstRow; row <= lastRow; row += 1) {
    const rowY = torso.positions[row * columns * 3 + 1] as number
    if (Math.abs(rowY - y) > EDGE_BAND_CM / 2) continue
    for (let column = 0; column < columns - 1; column += 1) {
      const vertex = row * columns + column
      points.push([
        torso.positions[vertex * 3] as number,
        torso.positions[vertex * 3 + 2] as number,
      ])
    }
  }
  return points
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
    if (weight <= 0 && y / (columns - 1) <= edge.edgeY) continue
    const side = Math.sign(center[0]) || 1
    const rowY = y / (columns - 1)
    // Над краем штанина идёт по контуру туловищной части и полого уходит под неё.
    const above = rowY > edge.edgeY
    const source = above ? torsoPointsAt(torso, rowY) : edge.points
    const cover = source.filter((point) => point[0] * side >= 0)
    if (cover.length < 3) continue
    const ring: Point2[] = []
    for (let column = 0; column < columns - 1; column += 1) {
      const vertex = row * columns + column
      ring.push([positions[vertex * 3] as number, positions[vertex * 3 + 2] as number])
    }
    const radii = radialProfile(convexHull(above ? cover : [...ring, ...cover]), center, SEGMENTS)
    const sink = above ? (1 - weight) * (JOIN_GAP_CM + SINK_CM) : 0
    for (let column = 0; column < columns; column += 1) {
      const vertex = row * columns + column
      const dx = (positions[vertex * 3] as number) - center[0]
      const dz = (positions[vertex * 3 + 2] as number) - center[1]
      const radius = Math.hypot(dx, dz)
      if (radius === 0) continue
      const target = profileAt(radii, Math.atan2(dz, dx)) + JOIN_GAP_CM - sink
      if (above) {
        // Над краем — ровно по контуру (и глубже под ним), в том числе внутрь.
        const scale = target / radius
        positions[vertex * 3] = center[0] + dx * scale
        positions[vertex * 3 + 2] = center[1] + dz * scale
        changed = true
        continue
      }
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
