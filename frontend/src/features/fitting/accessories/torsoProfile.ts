// Форма туловища в одежде по уровням: расстояние от вертикальной оси до поверхности
// «тело + надетые вещи» по равным углам (с +X к +Z). По ней ремень, платок и ремешок
// сумки ложатся поверх одежды, а не уходят внутрь. Чистые функции без three.js.
import { PART } from '../../avatar/humanModel'
import { toRing } from '../../avatar/loft'
import { outlineRadii } from '../../avatar/profile'
import { sectionAt, type BodyModel, type BodySurface, type PartName } from '../../avatar/sections'

/** Число направлений по кругу. */
export const PROFILE_SEGMENTS = 48
/** Шаг уровней по высоте, см. */
const LEVEL_STEP_CM = 1
/** Сколько раз сглаживать контур по кругу и по высоте. */
const SMOOTH_PASSES = 2

export interface TorsoProfile {
  /** Центр сечения на высоте y (x, z). */
  centerAt: (y: number) => [number, number]
  /** Расстояние от центра сечения до поверхности по направлению angle на высоте y. */
  radiusAt: (y: number, angle: number) => number
  /** Точка поверхности по направлению angle на высоте y, отодвинутая наружу на gap. */
  pointAt: (y: number, angle: number, gap: number) => [number, number, number]
}

/** Номер сектора по углу (с +X к +Z) с переходом через 2π. */
export function sectorOf(angle: number, segments = PROFILE_SEGMENTS): number {
  const turn = 2 * Math.PI
  const wrapped = ((angle % turn) + turn) % turn
  return Math.floor((wrapped / turn) * segments) % segments
}

/** Пустые сектора (0) заполняются линейно между ближайшими заполненными соседями. */
export function fillEmpty(radii: number[]): number[] {
  const filled = radii.map((radius, index) => ({ radius, index })).filter((s) => s.radius > 0)
  if (filled.length === 0) return radii
  const count = radii.length
  return radii.map((radius, index) => {
    if (radius > 0) return radius
    const before = [...filled].reverse().find((s) => s.index < index) ?? filled[filled.length - 1]
    const after = filled.find((s) => s.index > index) ?? filled[0]
    if (!before || !after) return radius
    const span = (after.index - before.index + count) % count || count
    const t = ((index - before.index + count) % count) / span
    return before.radius + (after.radius - before.radius) * t
  })
}

/** Сглаживание по кругу фильтром [1, 2, 1]. */
function smoothAround(radii: number[]): number[] {
  const count = radii.length
  return radii.map(
    (radius, index) =>
      0.25 * (radii[(index - 1 + count) % count] as number) +
      0.5 * radius +
      0.25 * (radii[(index + 1) % count] as number),
  )
}

/** Одно сечение: центр по габаритам и наибольшие радиусы по секторам. */
interface Level {
  center: [number, number]
  radii: number[]
}

/** Точки полосы высот [low, high) выбранных частей тела. */
function bandPoints(
  surface: BodySurface,
  parts: ReadonlySet<number>,
  low: number,
  high: number,
): Array<[number, number]> {
  const points: Array<[number, number]> = []
  const count = Math.min(surface.count, surface.parts.length)
  for (let vertex = 0; vertex < count; vertex += 1) {
    if (!parts.has(surface.parts[vertex] as number)) continue
    const y = surface.positions[vertex * 3 + 1] as number
    if (y < low || y >= high) continue
    points.push([
      surface.positions[vertex * 3] as number,
      surface.positions[vertex * 3 + 2] as number,
    ])
  }
  return points
}

/** Сечение полосы высот; без точек — null. */
function levelOf(points: Array<[number, number]>): Level | null {
  if (points.length === 0) return null
  const xs = points.map((point) => point[0])
  const zs = points.map((point) => point[1])
  const center: [number, number] = [
    (Math.min(...xs) + Math.max(...xs)) / 2,
    (Math.min(...zs) + Math.max(...zs)) / 2,
  ]
  const radii = Array.from({ length: PROFILE_SEGMENTS }, () => 0)
  for (const [x, z] of points) {
    const sector = sectorOf(Math.atan2(z - center[1], x - center[0]))
    radii[sector] = Math.max(radii[sector] as number, Math.hypot(x - center[0], z - center[1]))
  }
  let smooth = fillEmpty(radii)
  for (let pass = 0; pass < SMOOTH_PASSES; pass += 1) smooth = smoothAround(smooth)
  // Сглаживание не должно утопить выступ одежды внутрь: берём наибольшее из двух.
  return { center, radii: smooth.map((radius, index) => Math.max(radius, radii[index] as number)) }
}

/**
 * Профиль туловища в одежде между высотами yMin и yMax. parts — номера частей поверхности
 * (обычно только туловище: руки и ноги в профиль не входят).
 */
export function torsoProfile(
  surface: BodySurface,
  yMin: number,
  yMax: number,
  parts: ReadonlySet<number> = new Set([PART.torso]),
): TorsoProfile {
  const levels: Level[] = []
  for (let y = yMin; y <= yMax + 1e-6; y += LEVEL_STEP_CM) {
    const level = levelOf(bandPoints(surface, parts, y - LEVEL_STEP_CM, y + LEVEL_STEP_CM))
    const previous = levels[levels.length - 1]
    levels.push(level ?? previous ?? { center: [0, 0], radii: Array(PROFILE_SEGMENTS).fill(1) })
  }
  const levelAt = (y: number) => {
    const position = Math.min(Math.max((y - yMin) / LEVEL_STEP_CM, 0), levels.length - 1)
    const index = Math.min(Math.floor(position), levels.length - 2)
    const t = levels.length > 1 ? position - Math.max(index, 0) : 0
    const low = levels[Math.max(index, 0)] as Level
    const high = levels[Math.min(index + 1, levels.length - 1)] as Level
    return { low, high, t }
  }
  const centerAt = (y: number): [number, number] => {
    const { low, high, t } = levelAt(y)
    return [
      low.center[0] + (high.center[0] - low.center[0]) * t,
      low.center[1] + (high.center[1] - low.center[1]) * t,
    ]
  }
  const radiusAt = (y: number, angle: number) => {
    const { low, high, t } = levelAt(y)
    const position = ((((angle / (2 * Math.PI)) % 1) + 1) % 1) * PROFILE_SEGMENTS
    const first = Math.floor(position) % PROFILE_SEGMENTS
    const second = (first + 1) % PROFILE_SEGMENTS
    const share = position - Math.floor(position)
    const around = (level: Level) =>
      (level.radii[first] as number) * (1 - share) + (level.radii[second] as number) * share
    return around(low) * (1 - t) + around(high) * t
  }
  const pointAt = (y: number, angle: number, gap: number): [number, number, number] => {
    const [x, z] = centerAt(y)
    const radius = radiusAt(y, angle) + gap
    return [x + radius * Math.cos(angle), y, z + radius * Math.sin(angle)]
  }
  return { centerAt, radiusAt, pointAt }
}

/** Номера частей поверхности для частей модели тела. */
const PART_IDS: Record<PartName, number> = {
  torso: PART.torso,
  head: PART.head,
  rightArm: PART.armPositiveX,
  leftArm: PART.armNegativeX,
  rightLeg: PART.legPositiveX,
  leftLeg: PART.legNegativeX,
}

/**
 * Поверхность тела: у тела-скана — его вершины, у процедурной фигуры — точки контуров её
 * сечений. Так аксессуары строятся и пока скан тела ещё грузится.
 */
export function bodySurfaceOf(body: BodyModel): BodySurface {
  if (body.surface) return body.surface
  const points: number[] = []
  const parts: number[] = []
  for (const [name, part] of Object.entries(body.parts) as Array<
    [PartName, BodyModel['parts'][PartName]]
  >) {
    const first = part.sections[0]
    const last = part.sections[part.sections.length - 1]
    if (!first || !last) continue
    // Сечения процедурной фигуры редкие: берём промежуточные через каждый сантиметр.
    for (let y = first.y; y <= last.y; y += LEVEL_STEP_CM) {
      const section = sectionAt(part.sections, y)
      const ring = toRing(section, [1, 1, 1])
      outlineRadii(ring, PROFILE_SEGMENTS).forEach((radius, k) => {
        const angle = (2 * Math.PI * (k + 0.5)) / PROFILE_SEGMENTS
        points.push(
          ring.centerX + radius * Math.cos(angle),
          y,
          ring.centerZ + radius * Math.sin(angle),
        )
        parts.push(PART_IDS[name])
      })
    }
  }
  return {
    positions: Float32Array.from(points),
    parts: Uint8Array.from(parts),
    count: parts.length,
  }
}
