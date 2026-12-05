// «Шапка» волос: кожа головы выше линии роста волос, приподнятая над головой на толщину
// причёски. Берутся сами треугольники головы MakeHuman, поэтому шапка точно повторяет
// форму черепа подогнанного тела. Чистые функции без three.js.
import { aboveHairline, type HeadFrame, type Vec3 } from './hairFrame'
import { finishPiece, normalize, type HairMeshData } from './hairGeometry'
import { PART, type HumanModel } from './humanModel'
import { vertexNormals } from './humanMesh'

/** Как волосы лежат на голове. */
export interface CapStyle {
  /** Толщина у линии роста и на макушке (см при масштабе головы 1). */
  edgeThicknessCm: number
  crownThicknessCm: number
  /** На каком расстоянии от линии роста (см) толщина набирается полностью. */
  rampCm: number
  /** Желаемое направление прядей в точке (до проекции на поверхность). */
  flow: (frame: HeadFrame, point: Vec3) => Vec3
}

/**
 * Ближе к оси головы (см при масштабе 1) лежат только внутренние поверхности сетки (полость
 * рта и глотка): они под волосы не попадают, даже если ниже затылка по азимуту.
 */
const INNER_RADIUS_CM = 5
/** Условная высота над линией роста для внутренних вершин: заведомо не волосы. */
const INNER_ABOVE_CM = -1000

/** Треугольники берутся, если хоть одна вершина не ниже линии роста больше чем на столько. */
const CAP_MARGIN_CM = 1.2

/** Сглаженная ступенька 0..1. */
function smoothstep(from: number, to: number, value: number): number {
  const share = Math.min(Math.max((value - from) / (to - from), 0), 1)
  return share * share * (3 - 2 * share)
}

/** Вершина из массива положений. */
function pointAt(positions: Float32Array, vertex: number): Vec3 {
  return [
    positions[vertex * 3] as number,
    positions[vertex * 3 + 1] as number,
    positions[vertex * 3 + 2] as number,
  ]
}

/**
 * Части тела под волосами: голова и туловище — по весам костей MakeHuman затылок и низ
 * за ушами относятся к шее (туловищу). Ниже линии роста волос туловища нет.
 */
const SCALP_PARTS: ReadonlySet<number> = new Set([PART.head, PART.torso])

/** Треугольники головы и шеи рядом с линией роста волос и выше её (индексы тела). */
function scalpTriangles(model: HumanModel, above: Float32Array, margin: number): number[] {
  const result: number[] = []
  for (let corner = 0; corner < model.indices.length; corner += 3) {
    const corners = [0, 1, 2].map((offset) => model.indices[corner + offset] as number)
    if (!corners.every((vertex) => SCALP_PARTS.has(model.parts[vertex] as number))) continue
    if (Math.max(...corners.map((vertex) => above[vertex] as number)) < -margin) continue
    result.push(...corners)
  }
  return result
}

/** Толщина волос в вершине: у линии роста тонко, к макушке — полный объём. */
function capThickness(style: CapStyle, frame: HeadFrame, point: Vec3, above: number): number {
  const top = smoothstep(frame.eyeY, frame.topY, point[1])
  const full = style.edgeThicknessCm + (style.crownThicknessCm - style.edgeThicknessCm) * top
  const ramp = smoothstep(0, style.rampCm * frame.scale, above)
  return (0.25 + 0.75 * ramp) * full * frame.scale
}

/**
 * Шапка волос подогнанного тела: positions — вершины после fitHuman. Вершины кожи головы
 * сдвигаются наружу по нормали на толщину волос.
 */
export function hairCap(
  model: HumanModel,
  positions: Float32Array,
  frame: HeadFrame,
  style: CapStyle,
): HairMeshData {
  const count = model.vertexCount
  const body = positions.subarray(0, count * 3)
  const above = new Float32Array(count)
  for (let vertex = 0; vertex < count; vertex += 1) {
    const point = pointAt(body, vertex)
    const radius = Math.hypot(point[0] - frame.center[0], point[2] - frame.center[2])
    // Внутренние вершины помечаются как далеко ниже линии роста.
    above[vertex] =
      radius < INNER_RADIUS_CM * frame.scale && point[1] < frame.eyeY
        ? INNER_ABOVE_CM
        : aboveHairline(frame, point)
  }
  const triangles = scalpTriangles(model, above, CAP_MARGIN_CM * frame.scale)
  const bodyNormals = vertexNormals(body, Uint32Array.from(model.indices), count)
  // Новые номера только для вершин шапки.
  const remap = new Map<number, number>()
  for (const vertex of triangles) if (!remap.has(vertex)) remap.set(vertex, remap.size)
  const capPositions = new Float32Array(remap.size * 3)
  const sources: number[] = []
  for (const [vertex, index] of remap) {
    const point = pointAt(body, vertex)
    const normal = normalize(pointAt(bodyNormals, vertex))
    const lift = capThickness(style, frame, point, above[vertex] as number)
    capPositions.set(
      [point[0] + normal[0] * lift, point[1] + normal[1] * lift, point[2] + normal[2] * lift],
      index * 3,
    )
    sources[index] = vertex
  }
  const indices = Uint32Array.from(triangles, (vertex) => remap.get(vertex) as number)
  return finishPiece(capPositions, indices, (index) => {
    const vertex = sources[index] as number
    return {
      edge: above[vertex] as number,
      flow: style.flow(frame, pointAt(capPositions, index)),
      shade: 1,
    }
  })
}
