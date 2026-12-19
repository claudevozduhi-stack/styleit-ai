// Плечо верха с рукавами. Сечения туловища выше подмышки обрезаны по ширине груди
// (дельтовидные мышцы отданы руке), поэтому туловищная деталь кончалась у основания шеи
// узкой «полкой», а рукав начинался ниже. Между ними на верху плеча просвечивало тело,
// а угол полки торчал «шипом». Здесь плечо детали плавно доводится до середины верха
// руки — как плечевой шов настоящей вещи: окат рукава уходит под ткань плеча.
// Чистые функции без three.js.
import type { BodyModel, Section } from '../avatar/sections'
import { rayToOutline } from './recenter'

/** На какую долю радиуса верха руки плечо заходит за середину руки. */
const REACH_PAST_ARM_CENTER = 0.9
/** Насколько ниже основания шеи плечо уже не расширяется (горловина своя), см. */
const NECK_GAP_CM = 1

/** Гладкая ступенька 0..1 (smoothstep). */
function smoothStep(t: number): number {
  const clamped = Math.min(Math.max(t, 0), 1)
  return clamped * clamped * (3 - 2 * clamped)
}

/** Радиус контура на угле, ближайшем к angle. */
function radiusAt(radii: number[], angle: number): number {
  const count = radii.length
  const index = Math.round((angle / (2 * Math.PI)) * count)
  return radii[((index % count) + count) % count] as number
}

/** Верх руки: высота, центр по X и средний радиус последнего сечения. */
interface ArmTop {
  y: number
  centerX: number
  radius: number
}

/** Верх руки по её сечениям; null — у руки нет сечений. */
function armTop(sections: Section[]): ArmTop | null {
  const top = sections[sections.length - 1]
  if (!top) return null
  return { y: top.y, centerX: top.centerX, radius: top.girth / (2 * Math.PI) }
}

/**
 * Растягивает одну половину контура (side: +1 — к +X, −1 — к −X) вдоль X в stretch раз
 * от вертикали через центр. Растяжение половины выпуклого контура оставляет его
 * выпуклым (в отличие от объединения с эллипсом): ткань не проваливается внутрь у груди.
 * Радиусы снова снимаются по тем же равным углам.
 */
function stretchSide(radii: number[], side: 1 | -1, stretch: number): number[] {
  const count = radii.length
  const points = radii.map((radius, k) => {
    const angle = (2 * Math.PI * k) / count
    const x = radius * Math.cos(angle)
    return [x * side > 0 ? x * stretch : x, radius * Math.sin(angle)] as const
  })
  return radii.map((radius, k) => {
    const angle = (2 * Math.PI * k) / count
    return Math.max(radius, rayToOutline(points, 0, 0, angle) ?? radius)
  })
}

/**
 * Сечение туловищной детали с плечами до верха рук. t — 0..1, насколько плечо уже
 * доведено до руки на этой высоте (0 у подмышки, 1 у верха руки).
 */
function yokeSection(section: Section, arms: [ArmTop, ArmTop], t: number): Section {
  const own = section.radii
  if (!own || own.length === 0 || t <= 0) return section
  let radii = own
  for (const arm of arms) {
    const side: 1 | -1 = arm.centerX >= section.centerX ? 1 : -1
    const ownWidth = radiusAt(own, side > 0 ? 0 : Math.PI)
    const reach = Math.abs(arm.centerX - section.centerX) + arm.radius * REACH_PAST_ARM_CENTER
    if (reach <= ownWidth) continue
    radii = stretchSide(radii, side, 1 + ((reach - ownWidth) / ownWidth) * t)
  }
  // Обхват растёт вместе с контуром: запас считается от нового сечения.
  const grown = radii.reduce((sum, radius) => sum + radius, 0)
  const before = own.reduce((sum, radius) => sum + radius, 0)
  return { ...section, radii, girth: section.girth * (grown / before) }
}

/**
 * Плечи туловищной детали верха с рукавами: от подмышки до основания шеи контур плавно
 * расширяется до середины верха каждой руки. Ниже подмышки и у шеи сечения не меняются.
 */
export function shoulderYoke(body: BodyModel, sections: Section[]): Section[] {
  const left = armTop(body.parts.leftArm.sections)
  const right = armTop(body.parts.rightArm.sections)
  if (!left || !right) return sections
  const { armpitY, neckBaseY } = body.landmarks
  const topY = Math.max((left.y + right.y) / 2, armpitY + 1)
  return sections.map((section) => {
    if (section.y <= armpitY || section.y > neckBaseY - NECK_GAP_CM) return section
    return yokeSection(section, [left, right], smoothStep((section.y - armpitY) / (topY - armpitY)))
  })
}
