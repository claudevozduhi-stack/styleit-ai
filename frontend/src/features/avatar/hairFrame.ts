// Опора для причёски: центр черепа, уровень глаз, масштаб головы, форма головы по
// направлениям (сферическая карта) и форма тела ниже головы по уровням (куда ложатся пряди).
// Чистые функции без three.js.
import type { FittedHuman } from './humanFit'
import { PART, jointPosition, type HumanModel } from './humanModel'
import { slicePoints, smoothAround, trianglesOf, type Point2, type TriangleSet } from './meshSlice'

export type Vec3 = [number, number, number]

/** Расстояние между центрами глаз головы, для которой заданы длины в каталоге причёсок (см). */
const REFERENCE_EYE_GAP_CM = 6.02
/** Центр черепа выше центра глаз на эту долю (в см эталонной головы). */
const CRANIUM_ABOVE_EYES = 2.5
/** Разрешение сферической карты головы: направлений по кругу и от макушки вниз. */
export const AZIMUTH_STEPS = 96
const POLAR_STEPS = 48

/** Всё, что нужно генератору волос. Углы по кругу — от +X против часовой стрелки к +Z. */
export interface HairFrame {
  /** Центр черепа (см). */
  center: Vec3
  eyeY: number
  /** Масштаб головы относительно эталонной. */
  scale: number
  /** Уровень плечевых суставов (см): ниже пряди уходят за спину. */
  shoulderY: number
  /** Расстояние от центра черепа до кожи по направлению (азимут, угол от вертикали). */
  headRadius: (azimuth: number, polar: number) => number
  /**
   * Расстояние от вертикальной оси через центр черепа до тела (без рук) или до надетой
   * поверх него одежды на уровне y — что дальше.
   */
  bodyRadius: (azimuth: number, y: number) => number
}

/** Номер ячейки по кругу с переходом через 2π. */
function wrapIndex(index: number, size: number): number {
  return ((index % size) + size) % size
}

/** Сферическая карта: наибольшее расстояние вершин головы по ячейкам направлений. */
function headMap(model: HumanModel, positions: Float32Array, center: Vec3): Float32Array {
  const map = new Float32Array(AZIMUTH_STEPS * POLAR_STEPS)
  for (let vertex = 0; vertex < model.vertexCount; vertex += 1) {
    if (model.parts[vertex] !== PART.head) continue
    const dx = (positions[vertex * 3] as number) - center[0]
    const dy = (positions[vertex * 3 + 1] as number) - center[1]
    const dz = (positions[vertex * 3 + 2] as number) - center[2]
    const radius = Math.hypot(dx, dy, dz)
    const polar = Math.acos(Math.min(Math.max(dy / radius, -1), 1))
    const azimuth = Math.atan2(dz, dx)
    const column = wrapIndex(Math.round((azimuth / (2 * Math.PI)) * AZIMUTH_STEPS), AZIMUTH_STEPS)
    const row = Math.min(Math.round((polar / Math.PI) * (POLAR_STEPS - 1)), POLAR_STEPS - 1)
    const cell = row * AZIMUTH_STEPS + column
    map[cell] = Math.max(map[cell] as number, radius)
  }
  return fillAndSmooth(map)
}

/** Заполняет пустые ячейки соседями и сглаживает карту, чтобы шапка волос была ровной. */
function fillAndSmooth(map: Float32Array): Float32Array {
  let current = map
  for (let pass = 0; pass < 12; pass += 1) {
    const next = current.slice()
    for (let row = 0; row < POLAR_STEPS; row += 1) {
      for (let column = 0; column < AZIMUTH_STEPS; column += 1) {
        let sum = 0
        let count = 0
        for (const [dr, dc] of [
          [0, 1],
          [0, -1],
          [1, 0],
          [-1, 0],
          [0, 0],
        ] as const) {
          const r = row + dr
          if (r < 0 || r >= POLAR_STEPS) continue
          const value = current[r * AZIMUTH_STEPS + wrapIndex(column + dc, AZIMUTH_STEPS)] as number
          if (value > 0) {
            sum += value
            count += 1
          }
        }
        const cell = row * AZIMUTH_STEPS + column
        // Пустые ячейки берут среднее соседей, заполненные — сглаживаются, но не проседают.
        const average = count > 0 ? sum / count : 0
        next[cell] =
          (current[cell] as number) > 0
            ? Math.max(average, (current[cell] as number) * 0.97)
            : average
      }
    }
    current = next
  }
  return current
}

/** Билинейная выборка из сферической карты. */
function sampleMap(map: Float32Array, azimuth: number, polar: number): number {
  const u = (azimuth / (2 * Math.PI)) * AZIMUTH_STEPS
  const v = Math.min(Math.max((polar / Math.PI) * (POLAR_STEPS - 1), 0), POLAR_STEPS - 1)
  const c0 = Math.floor(u)
  const r0 = Math.min(Math.floor(v), POLAR_STEPS - 2)
  const tu = u - c0
  const tv = v - r0
  const at = (row: number, column: number) =>
    map[row * AZIMUTH_STEPS + wrapIndex(column, AZIMUTH_STEPS)] as number
  const top = at(r0, c0) * (1 - tu) + at(r0, c0 + 1) * tu
  const bottom = at(r0 + 1, c0) * (1 - tu) + at(r0 + 1, c0 + 1) * tu
  return top * (1 - tv) + bottom * tv
}

/**
 * Настоящий (не выпуклый) контур среза по направлениям: самая дальняя точка среза в
 * каждой ячейке угла. Выпуклая оболочка закрыла бы впадину между шеей и плечом, и волосы
 * легли бы на плечи «накидкой».
 */
function radialContour(points: Point2[], axis: [number, number]): number[] {
  const radii = new Array<number>(AZIMUTH_STEPS).fill(0)
  for (const [x, z] of points) {
    const dx = x - axis[0]
    const dz = z - axis[1]
    const column = wrapIndex(
      Math.round((Math.atan2(dz, dx) / (2 * Math.PI)) * AZIMUTH_STEPS),
      AZIMUTH_STEPS,
    )
    radii[column] = Math.max(radii[column] as number, Math.hypot(dx, dz))
  }
  // Пустые ячейки (между редкими точками среза) — по ближайшим заполненным соседям.
  const filled = radii.map((radius, column) => {
    if (radius > 0) return radius
    for (let reach = 1; reach < AZIMUTH_STEPS / 2; reach += 1) {
      const before = radii[wrapIndex(column - reach, AZIMUTH_STEPS)] as number
      const after = radii[wrapIndex(column + reach, AZIMUTH_STEPS)] as number
      if (before > 0 || after > 0) return Math.max(before, after)
    }
    return 0
  })
  return smoothAround(filled, 2, 0.97)
}

/** Контуры одежды по уровням: вершины сеток вещей, разложенные по сантиметрам высоты. */
function obstacleContours(
  obstacles: Float32Array[],
  axis: [number, number],
): Map<number, number[]> {
  const byLevel = new Map<number, Point2[]>()
  for (const positions of obstacles) {
    for (let index = 0; index < positions.length; index += 3) {
      const level = Math.round(positions[index + 1] as number)
      const points = byLevel.get(level) ?? []
      points.push([positions[index] as number, positions[index + 2] as number])
      byLevel.set(level, points)
    }
  }
  const result = new Map<number, number[]>()
  byLevel.forEach((points, level) => result.set(level, radialContour(points, axis)))
  return result
}

/** Линейная выборка контура по углу. */
function sampleContour(radii: number[], azimuth: number): number {
  const u = (azimuth / (2 * Math.PI)) * AZIMUTH_STEPS
  const k = Math.floor(u)
  const t = u - k
  return (
    (radii[wrapIndex(k, AZIMUTH_STEPS)] as number) * (1 - t) +
    (radii[wrapIndex(k + 1, AZIMUTH_STEPS)] as number) * t
  )
}

/** Контуры тела (кешируются по сантиметру высоты) с учётом одежды поверх тела. */
function bodyProfiles(
  positions: Float32Array,
  set: TriangleSet,
  axis: [number, number],
  clothes: Map<number, number[]>,
) {
  const cache = new Map<number, number[]>()
  return (azimuth: number, y: number): number => {
    const level = Math.round(y)
    let radii = cache.get(level)
    if (!radii) {
      radii = radialContour(slicePoints(positions, set, level), axis)
      cache.set(level, radii)
    }
    const garment = clothes.get(level)
    const body = sampleContour(radii, azimuth)
    return garment ? Math.max(body, sampleContour(garment, azimuth)) : body
  }
}

/**
 * Опора причёски по подогнанному телу. obstacles — вершины надетых вещей (см): пряди
 * ложатся поверх одежды, а не уходят под неё.
 */
export function hairFrame(
  model: HumanModel,
  fitted: FittedHuman,
  obstacles: Float32Array[] = [],
): HairFrame {
  const { positions } = fitted
  // Центры глаз — суставы MakeHuman: они есть и у гладкого лица манекена.
  const left = jointPosition(model, positions, 'l-eye')
  const right = jointPosition(model, positions, 'r-eye')
  const scale = Math.hypot(left[0] - right[0], left[2] - right[2]) / REFERENCE_EYE_GAP_CM
  const eyeY = (left[1] + right[1]) / 2
  const headJoint = jointPosition(model, positions, 'head')
  const center: Vec3 = [0, eyeY + CRANIUM_ABOVE_EYES * scale, headJoint[2]]
  const map = headMap(model, positions, center)
  const torsoAndHead = trianglesOf(
    positions,
    model.indices,
    model.parts,
    new Set([PART.torso, PART.head]),
  )
  return {
    center,
    eyeY,
    scale,
    shoulderY: jointPosition(model, positions, 'l-shoulder')[1],
    headRadius: (azimuth, polar) => sampleMap(map, azimuth, polar),
    bodyRadius: bodyProfiles(
      positions,
      torsoAndHead,
      [center[0], center[2]],
      obstacleContours(obstacles, [center[0], center[2]]),
    ),
  }
}

/** Точка на луче из центра черепа на расстоянии radius. */
export function sphericalPoint(
  frame: HairFrame,
  azimuth: number,
  polar: number,
  radius: number,
): Vec3 {
  const ring = Math.sin(polar) * radius
  return [
    frame.center[0] + ring * Math.cos(azimuth),
    frame.center[1] + Math.cos(polar) * radius,
    frame.center[2] + ring * Math.sin(azimuth),
  ]
}
