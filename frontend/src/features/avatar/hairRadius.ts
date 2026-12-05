// Расстояния от оси головы для висящих волос: где кончается тело (чтобы пряди его не
// протыкали) и где лежит поверхность шапки волос (чтобы пряди выходили из-под неё без
// зазора). Чистые функции без three.js.
import { headAzimuth, type HeadFrame, type Vec3 } from './hairFrame'
import type { HairMeshData } from './hairGeometry'
import { PART, type HumanModel } from './humanModel'

/** Радиус в точке: азимут вокруг оси головы (рад) и высота (см) → расстояние от оси (см). */
export type RadiusField = (azimuth: number, y: number) => number

/** Окрестность по азимуту и полоса высот, где ищутся вершины тела. */
const BODY_SEARCH_RAD = 0.09
const BODY_SEARCH_CM = 1.5
/** Какие высоты тела вообще могут оказаться рядом с волосами (см от уровня глаз). */
const BODY_ABOVE_EYES_CM = 6
const BODY_BELOW_EYES_CM = 20

/** Наименьшая разность углов (рад). */
export function angleGap(a: number, b: number): number {
  const gap = Math.abs(a - b) % (2 * Math.PI)
  return gap > Math.PI ? 2 * Math.PI - gap : gap
}

/** Горизонтальное расстояние точки от оси головы. */
export function axisRadius(frame: HeadFrame, x: number, z: number): number {
  return Math.hypot(x - frame.center[0], z - frame.center[2])
}

/** Точка на азимуте и радиусе вокруг оси головы. */
export function aroundHead(frame: HeadFrame, azimuth: number, radius: number, y: number): Vec3 {
  return [
    frame.center[0] + Math.sin(azimuth) * radius,
    y,
    frame.center[2] + Math.cos(azimuth) * radius,
  ]
}

/**
 * Наибольшее расстояние от оси до тела (голова, шея, плечи — без рук) у азимута и высоты;
 * 0 — вершин рядом нет. positions — вершины после fitHuman.
 */
export function bodyRadius(
  frame: HeadFrame,
  model: HumanModel,
  positions: Float32Array,
): RadiusField {
  // Вершины раскладываются по секторам азимута шириной в окрестность поиска: запрос
  // смотрит только свой и два соседних сектора.
  const sectorCount = Math.floor((2 * Math.PI) / BODY_SEARCH_RAD)
  const sectorOf = (azimuth: number) =>
    Math.floor(((azimuth + Math.PI) / (2 * Math.PI)) * sectorCount) % sectorCount
  const sectors: Array<Array<[number, number, number]>> = Array.from(
    { length: sectorCount },
    () => [],
  )
  for (let vertex = 0; vertex < model.vertexCount; vertex += 1) {
    const part = model.parts[vertex]
    if (part !== PART.head && part !== PART.torso) continue
    const y = positions[vertex * 3 + 1] as number
    if (y > frame.eyeY + BODY_ABOVE_EYES_CM * frame.scale) continue
    if (y < frame.eyeY - BODY_BELOW_EYES_CM * frame.scale) continue
    const x = positions[vertex * 3] as number
    const z = positions[vertex * 3 + 2] as number
    const azimuth = headAzimuth(frame, x, z)
    sectors[sectorOf(azimuth)]?.push([azimuth, y, axisRadius(frame, x, z)])
  }
  return (azimuth, y) => {
    let radius = 0
    const sector = sectorOf(azimuth)
    for (const offset of [-1, 0, 1]) {
      for (const [around, height, distance] of sectors[
        (sector + offset + sectorCount) % sectorCount
      ] ?? []) {
        if (Math.abs(height - y) > BODY_SEARCH_CM * frame.scale) continue
        if (angleGap(around, azimuth) > BODY_SEARCH_RAD) continue
        radius = Math.max(radius, distance)
      }
    }
    return radius
  }
}

/** Вершина сетки. */
function vertexAt(positions: Float32Array, index: number): Vec3 {
  return [
    positions[index * 3] as number,
    positions[index * 3 + 1] as number,
    positions[index * 3 + 2] as number,
  ]
}

/**
 * Расстояние вдоль горизонтального луча из оси (origin, направление direction с нулевой
 * высотой) до треугольника abc; null — луч его не пересекает (Мёллер — Трумбор).
 */
function rayHit(origin: Vec3, direction: Vec3, a: Vec3, b: Vec3, c: Vec3): number | null {
  const ab: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
  const ac: Vec3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
  const p: Vec3 = [
    direction[1] * ac[2] - direction[2] * ac[1],
    direction[2] * ac[0] - direction[0] * ac[2],
    direction[0] * ac[1] - direction[1] * ac[0],
  ]
  const det = ab[0] * p[0] + ab[1] * p[1] + ab[2] * p[2]
  if (Math.abs(det) < 1e-9) return null
  const t: Vec3 = [origin[0] - a[0], origin[1] - a[1], origin[2] - a[2]]
  const u = (t[0] * p[0] + t[1] * p[1] + t[2] * p[2]) / det
  if (u < 0 || u > 1) return null
  const q: Vec3 = [
    t[1] * ab[2] - t[2] * ab[1],
    t[2] * ab[0] - t[0] * ab[2],
    t[0] * ab[1] - t[1] * ab[0],
  ]
  const v = (direction[0] * q[0] + direction[1] * q[1] + direction[2] * q[2]) / det
  if (v < 0 || u + v > 1) return null
  const distance = (ac[0] * q[0] + ac[1] * q[1] + ac[2] * q[2]) / det
  return distance > 0 ? distance : null
}

/**
 * Точное расстояние от оси до поверхности сетки (дальнее пересечение горизонтального
 * луча); 0 — луч сетку не задевает.
 */
export function meshRadius(frame: HeadFrame, mesh: HairMeshData): RadiusField {
  return (azimuth, y) => {
    const origin: Vec3 = [frame.center[0], y, frame.center[2]]
    const direction: Vec3 = [Math.sin(azimuth), 0, Math.cos(azimuth)]
    let radius = 0
    for (let corner = 0; corner < mesh.indices.length; corner += 3) {
      const a = vertexAt(mesh.positions, mesh.indices[corner] as number)
      const b = vertexAt(mesh.positions, mesh.indices[corner + 1] as number)
      const c = vertexAt(mesh.positions, mesh.indices[corner + 2] as number)
      // Быстрый отсев: треугольник целиком выше или ниже луча.
      if (Math.min(a[1], b[1], c[1]) > y || Math.max(a[1], b[1], c[1]) < y) continue
      const hit = rayHit(origin, direction, a, b, c)
      if (hit !== null) radius = Math.max(radius, hit)
    }
    return radius
  }
}
