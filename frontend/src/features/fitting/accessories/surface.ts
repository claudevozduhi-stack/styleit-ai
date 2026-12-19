// Внешняя поверхность одетой фигуры на нужной высоте: туловище тела и все надетые поверх
// него детали. По ней ложатся ремень, платок и ремешки сумок, не уходя внутрь ткани.
// Чистые функции без three.js; координаты в сантиметрах.
import { toRing, type LoftRing } from '../../avatar/loft'
import { outlineRadii } from '../../avatar/profile'
import { sectionAt, type BodyModel } from '../../avatar/sections'
import { ENCLOSE_SEGMENTS, convexRing, encloseRing } from '../enclose'
import type { GarmentPart } from '../garment'
import { innerRingAt } from '../layers'
import type { Vec3 } from '../footShape'

/** Белый цвет вершин колец: цвет аксессуара задаётся отдельно. */
const NEUTRAL: [number, number, number] = [1, 1, 1]

/**
 * Кольцо поверх туловища и всех туловищных деталей вещей на высоте y с зазором gapCm.
 * Рукава и штанины не учитываются: ремень и платок охватывают только корпус.
 */
export function outerRing(
  body: BodyModel,
  worn: readonly GarmentPart[],
  y: number,
  gapCm: number,
): LoftRing {
  const base = toRing(sectionAt(body.parts.torso.sections, y), NEUTRAL)
  const inner = worn
    .filter((part) => part.kind === 'torso')
    .flatMap((part) => {
      const ring = innerRingAt(part.rings, y)
      return ring ? [ring] : []
    })
  // Само тело тоже под аксессуаром: зазор считается и от кожи.
  return convexRing(encloseRing(base, [{ ...base, foldDepth: 0 }, ...inner], gapCm))
}

/** Радиус контура кольца в направлении angle (рад, от +X к +Z), линейно между отсчётами. */
export function radiusAt(ring: LoftRing, angle: number): number {
  const radii = outlineRadii(ring, ENCLOSE_SEGMENTS)
  const turn = (((angle / (2 * Math.PI)) % 1) + 1) % 1
  const position = turn * ENCLOSE_SEGMENTS
  const index = Math.floor(position)
  const t = position - index
  const from = radii[index % ENCLOSE_SEGMENTS] as number
  const to = radii[(index + 1) % ENCLOSE_SEGMENTS] as number
  return from + (to - from) * t
}

/** Точка контура кольца в направлении angle, отодвинутая наружу на extra (см). */
export function ringPointAt(ring: LoftRing, angle: number, extra = 0): Vec3 {
  const reach = radiusAt(ring, angle) + extra
  return [ring.centerX + reach * Math.cos(angle), ring.y, ring.centerZ + reach * Math.sin(angle)]
}

/** Направление наружу от центра кольца в направлении angle (горизонтальный единичный вектор). */
export function outwardAt(angle: number): Vec3 {
  return [Math.cos(angle), 0, Math.sin(angle)]
}

/**
 * Угол, под которым контур кольца проходит через x = targetX спереди (front = 1, z > 0)
 * или сзади (front = -1). Ищется перебором: контур выпуклый, решение одно на каждой стороне.
 */
export function angleAtX(ring: LoftRing, targetX: number, front: 1 | -1): number {
  const steps = 90
  let best = front > 0 ? Math.PI / 2 : -Math.PI / 2
  let bestError = Infinity
  for (let step = 0; step <= steps; step += 1) {
    const angle = (front * (Math.PI * step)) / steps
    const x = ring.centerX + radiusAt(ring, angle) * Math.cos(angle)
    const error = Math.abs(x - targetX)
    if (error < bestError) {
      bestError = error
      best = angle
    }
  }
  return best
}

/**
 * Точка на верху плеча одетой фигуры над x = targetX: самая высокая высота между низом
 * плеча и основанием шеи, на которой контур туловища с вещами ещё доходит до targetX.
 * Ремень сумки, положенный сюда, лежит на ткани, а не уходит под неё.
 */
export function shoulderTop(
  body: BodyModel,
  worn: readonly GarmentPart[],
  targetX: number,
  gapCm: number,
): Vec3 {
  const { shoulderY, neckBaseY } = body.landmarks
  let best: Vec3 = [targetX, shoulderY + gapCm, 0]
  for (let y = shoulderY - 6; y <= neckBaseY; y += 0.5) {
    const ring = outerRing(body, worn, y, gapCm)
    const side = targetX >= ring.centerX ? 0 : Math.PI
    const reach = ring.centerX + radiusAt(ring, side) * Math.cos(side)
    if (Math.abs(reach - ring.centerX) >= Math.abs(targetX - ring.centerX)) {
      best = [targetX, y + gapCm, ring.centerZ]
    }
  }
  return best
}
