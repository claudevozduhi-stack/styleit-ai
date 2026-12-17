// Ремешки и лямки сумок поверх одежды. Путь собирается из трёх видов участков:
// по туловищу (направление и высота → точка на профиле одежды), через плечо (по верху
// плеча в вертикальной плоскости, а не по горизонтальному сечению — иначе ремешок
// съезжал бы на край плеча) и прямые отрезки к углам корпуса сумки. Затем путь
// сглаживается, и по нему строится лента или цепочка. Чистые функции без three.js.
import type { MeshData, Rgb } from '../../avatar/loft'
import { PART } from '../../avatar/humanModel'
import type { BodySurface, Landmarks } from '../../avatar/sections'
import { combine, cross, gridMesh, tubeMesh, unit, type PointGrid, type Vec3 } from './meshGrid'
import type { TorsoProfile } from './torsoProfile'

/** Точка пути и направление «наружу» (от тела) в ней. */
export interface StrapNode {
  point: Vec3
  out: Vec3
}

/** Опорная точка на туловище: направление (рад, без свёртки) и высота. */
export type StrapControl = [angle: number, y: number]

/** Ширина и толщина ленты, зазор над одеждой, см. */
export const STRAP_WIDTH_CM = 2.5
const STRAP_THICKNESS_CM = 0.3
export const STRAP_GAP_CM = 0.5
/** Цепочка: радиус жгута, см. */
const CHAIN_RADIUS_CM = 0.35
/** Точек на отрезок между опорными точками и проходов сглаживания пути. */
const SAMPLES_PER_SPAN = 14
const SMOOTH_PASSES = 4
/** Проходов сглаживания верха плеча и направлений «наружу» вдоль пути. */
const ARC_SMOOTH_PASSES = 4
const OUT_SMOOTH_PASSES = 10

/** Сплайн Катмулла — Рома между p1 и p2. */
function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t
  const t3 = t2 * t
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  )
}

/** Угол, равный angle по модулю 2π и ближайший к reference: путь не делает лишний оборот. */
export function nearAngle(reference: number, angle: number): number {
  const turn = 2 * Math.PI
  return angle + Math.round((reference - angle) / turn) * turn
}

/** Направление точки от оси туловища на её высоте. */
export function angleOf(profile: TorsoProfile, point: Vec3): number {
  const [x, z] = profile.centerAt(point[1])
  return Math.atan2(point[2] - z, point[0] - x)
}

/**
 * Опорная точка на туловище под узлом пути: на той же высоте и с тем же x, на передней
 * (front) или задней стороне. Так участок по груди или спине продолжает дугу через плечо
 * без скачка: по направлению самого узла профиль на этой высоте упирается в край плеча.
 */
export function controlBelow(
  profile: TorsoProfile,
  node: StrapNode,
  front: boolean,
  reference: number,
): StrapControl {
  const y = node.point[1]
  const steps = 96
  let best = front ? Math.PI / 2 : -Math.PI / 2
  let bestMiss = Infinity
  for (let step = 0; step <= steps; step += 1) {
    const angle = (front ? 0 : -Math.PI) + (Math.PI * step) / steps
    const miss = Math.abs(profile.pointAt(y, angle, STRAP_GAP_CM)[0] - node.point[0])
    if (miss < bestMiss) {
      bestMiss = miss
      best = angle
    }
  }
  return [nearAngle(reference, best), y]
}

/** Участок по туловищу: плавно через опорные точки, на профиле одежды с зазором. */
export function torsoNodes(profile: TorsoProfile, controls: StrapControl[]): StrapNode[] {
  const nodes: StrapNode[] = []
  for (let index = 0; index < controls.length - 1; index += 1) {
    const p0 = controls[Math.max(index - 1, 0)] as StrapControl
    const p1 = controls[index] as StrapControl
    const p2 = controls[index + 1] as StrapControl
    const p3 = controls[Math.min(index + 2, controls.length - 1)] as StrapControl
    for (let step = 0; step < SAMPLES_PER_SPAN; step += 1) {
      const t = step / SAMPLES_PER_SPAN
      const angle = catmullRom(p0[0], p1[0], p2[0], p3[0], t)
      const y = catmullRom(p0[1], p1[1], p2[1], p3[1], t)
      nodes.push({
        point: profile.pointAt(y, angle, STRAP_GAP_CM),
        out: [Math.cos(angle), 0, Math.sin(angle)],
      })
    }
  }
  const [angle, y] = controls[controls.length - 1] as StrapControl
  nodes.push({
    point: profile.pointAt(y, angle, STRAP_GAP_CM),
    out: [Math.cos(angle), 0, Math.sin(angle)],
  })
  return nodes
}

/** Прямой участок между двумя узлами (к углу корпуса сумки). */
export function linkNodes(from: StrapNode, to: StrapNode, steps = 6): StrapNode[] {
  return Array.from({ length: steps + 1 }, (_, index) => {
    const t = index / steps
    return {
      point: combine([1 - t, from.point], [t, to.point]),
      out: unit(combine([1 - t, from.out], [t, to.out])),
    }
  })
}

/**
 * Участок через плечо спереди назад: по верху плеча (наибольшая высота туловища в одежде)
 * в плоскости x = середина между шеей и краем плеча. side: 1 — плечо при x > 0, −1 — при x < 0.
 */
export function shoulderArc(
  surface: BodySurface,
  profile: TorsoProfile,
  landmarks: Landmarks,
  side: 1 | -1,
  width = STRAP_WIDTH_CM,
): StrapNode[] {
  const [centerX] = profile.centerAt(landmarks.shoulderY)
  const sideAngle = side > 0 ? 0 : Math.PI
  const neck = profile.radiusAt(landmarks.neckBaseY, sideAngle)
  const edge = profile.radiusAt(landmarks.shoulderY - 2, sideAngle)
  const x = centerX + side * (neck + 0.45 * Math.max(edge - neck, 0))
  const low = landmarks.shoulderY - 5
  const tops = new Map<number, number>()
  const count = Math.min(surface.count, surface.parts.length)
  for (let vertex = 0; vertex < count; vertex += 1) {
    if (surface.parts[vertex] !== PART.torso) continue
    // Верх плеча — под всей шириной ленты, иначе складки ткани проступают по её краям.
    if (Math.abs((surface.positions[vertex * 3] as number) - x) > width / 2 + 0.3) continue
    const y = surface.positions[vertex * 3 + 1] as number
    if (y < low || y > landmarks.neckTopY) continue
    const bin = Math.round(surface.positions[vertex * 3 + 2] as number)
    tops.set(bin, Math.max(tops.get(bin) ?? -Infinity, y))
  }
  // Спереди назад: z убывает. Вершин одежды в узкой полосе мало, поэтому верх плеча
  // сглаживается несколько раз, иначе лента идёт ступеньками.
  let smooth = [...tops.entries()].sort((first, second) => second[0] - first[0])
  for (let pass = 0; pass < ARC_SMOOTH_PASSES; pass += 1) {
    const bins = smooth
    smooth = bins.map(([z], index) => {
      const around = [-1, 0, 1].map(
        (shift) => (bins[index + shift] ?? bins[index]) as [number, number],
      )
      return [z, 0.25 * around[0][1] + 0.5 * around[1][1] + 0.25 * around[2][1]] as [number, number]
    })
  }
  return smooth.map(([z, y], index) => {
    const before = smooth[Math.max(index - 1, 0)] as [number, number]
    const after = smooth[Math.min(index + 1, smooth.length - 1)] as [number, number]
    // Нормаль к профилю плеча в плоскости y–z: вверх и вперёд на переднем скате, назад — на заднем.
    const out = unit([0, -(after[0] - before[0]), after[1] - before[1]])
    const up: Vec3 = out[1] < 0 ? [0, -out[1], -out[2]] : out
    return { point: combine([1, [x, y, z]], [STRAP_GAP_CM, up]), out: up }
  })
}

/** Сглаживание пути: концы на месте, внутренние точки — среднее соседей [1, 2, 1]. */
export function smoothNodes(nodes: StrapNode[], passes = SMOOTH_PASSES): StrapNode[] {
  // Направления «наружу» сглаживаются сильнее точек: лента не перекручивается там, где
  // участок по плечу (наружу — вверх) переходит в участок по груди (наружу — вперёд).
  let current = nodes
  for (let pass = 0; pass < Math.max(passes, OUT_SMOOTH_PASSES); pass += 1) {
    const previous = current
    current = previous.map((node, index) => {
      const before = previous[index - 1]
      const after = previous[index + 1]
      if (!before || !after) return node
      return {
        point:
          pass < passes
            ? combine([0.25, before.point], [0.5, node.point], [0.25, after.point])
            : node.point,
        out: unit(combine([0.25, before.out], [0.5, node.out], [0.25, after.out])),
      }
    })
  }
  return current
}

/** Лента по пути: сечение — тонкий прямоугольник, лежит на одежде. */
export function ribbonMesh(nodes: StrapNode[], color: Rgb, width = STRAP_WIDTH_CM): MeshData {
  const half = width / 2
  const columns = nodes.map(({ point, out }, index) => {
    const before = (nodes[Math.max(index - 1, 0)] as StrapNode).point
    const after = (nodes[Math.min(index + 1, nodes.length - 1)] as StrapNode).point
    const tangent = unit(combine([1, after], [-1, before]))
    // «Наружу» перпендикулярно пути: лента лежит плашмя и не скручивается по ширине.
    const along = out[0] * tangent[0] + out[1] * tangent[1] + out[2] * tangent[2]
    const normal = unit(combine([1, out], [-along, tangent]))
    const across = unit(cross(tangent, normal))
    const at = (sideShift: number, lift: number): Vec3 =>
      combine([1, point], [sideShift * half, across], [lift, normal])
    return [at(-1, 0), at(-1, STRAP_THICKNESS_CM), at(1, STRAP_THICKNESS_CM), at(1, 0)]
  })
  // Строки — стороны сечения (замкнуты повтором первой), столбцы — вдоль пути.
  const grid: PointGrid = [0, 1, 2, 3, 0].map((sideIndex) =>
    columns.map((corners) => corners[sideIndex] as Vec3),
  )
  return gridMesh(grid, color, { closed: false })
}

/** Цепочка по пути: жгут, приподнятый над одеждой на свой радиус. */
export function chainMeshAlong(nodes: StrapNode[], color: Rgb): MeshData {
  const points = nodes.map(({ point, out }) => combine([1, point], [CHAIN_RADIUS_CM, out]))
  return tubeMesh(points, CHAIN_RADIUS_CM, color, 8)
}
