// Где ткань мнётся: поперечные заломы у щиколоток, под коленом, на сгибе локтя, у манжет
// и на талии свободного верха. Модуль только раскладывает глубину заломов по кольцам
// деталей (LoftRing.creases); форму волны и смещение сетки задаёт avatar/creaseWave.ts.
import type { ClothingCategory as Category } from '../../types/catalog'
import { DEFAULT_LOFT, type LoftRing } from '../avatar/loft'
import type { Landmarks } from '../avatar/sections'
import { fabricFor, type FabricKind } from './fabric'
import type { GarmentPart } from './garment'

/** Число направлений в массиве заломов кольца (как у сетки по окружности). */
export const CREASE_SEGMENTS = DEFAULT_LOFT.radialSegments

/** С какой стороны детали собираются заломы. */
export type CreaseFacing = 'around' | 'front' | 'back' | 'sides' | 'break'

/** Зона заломов: где по высоте, с какой стороны и какой глубины (см). */
export interface CreaseZone {
  facing: CreaseFacing
  depthCm: number
  /** Доля глубины на высоте y, 0..1. */
  weight: (y: number) => number
  /** Насколько натяжение тесного размера разглаживает заломы, 0..1. */
  strainRelief: number
}

/**
 * Мягкость ткани: мягкая ткань мнётся мельче и чаще, жёсткая — меньше. Деним собирается
 * у щиколотки особенно сильно, кожа почти держит форму.
 */
const FABRIC_CREASING: Record<FabricKind, number> = {
  knit: 1,
  woven: 0.9,
  denim: 1.15,
  wool: 0.8,
  leather: 0.6,
}

/** Глубина заломов по зонам, см (до множителя ткани). */
const DEPTH_CM = {
  /** Залом у щиколотки: длинная штанина опирается на верх обуви. */
  stack: 0.8,
  /** Под коленом: ткань собирается на сгибе. */
  knee: 0.45,
  /** «Усы» спереди у верха бедра (у джинсов). */
  whiskers: 0.3,
  /** На сгибе локтя длинного рукава. */
  elbow: 0.3,
  /** У манжеты: рукав длиннее руки и собирается над запястьем. */
  cuff: 0.45,
  /** На боках у талии свободного верха. */
  waist: 0.35,
} as const

/**
 * Высота залома над щиколоткой и заломов над манжетой, см. Штанина ложится на обувь одним-
 * двумя заломами у низа, а не «гармошкой» до середины голени.
 */
const STACK_HEIGHT_CM = 10
const CUFF_HEIGHT_CM = 8

/** Гауссов «холм» по высоте: 1 в center, спадает с полушириной width. */
export function bump(center: number, width: number): (y: number) => number {
  return (y) => Math.exp(-((y - center) ** 2) / (2 * width * width))
}

/** Плавный спуск от 1 на высоте edge до 0 на height выше неё. */
export function rampAbove(edge: number, height: number): (y: number) => number {
  return (y) => {
    const t = Math.min(Math.max(1 - (y - edge) / height, 0), 1)
    return t * t * (3 - 2 * t)
  }
}

/** Вес стороны: угол 0 — вправо по X, π/2 — вперёд по Z. */
export function facingWeight(facing: CreaseFacing, angle: number): number {
  const front = 0.5 * (1 + Math.sin(angle))
  switch (facing) {
    case 'around':
      return 0.75 + 0.25 * front
    case 'front':
      return front * front
    case 'back':
      return (1 - front) * (1 - front)
    case 'sides':
      return Math.cos(angle) ** 2
    case 'break':
      // Штанина ложится на подъём обуви: залом спереди и по бокам, сзади ткань висит ровнее.
      return 0.3 + 0.7 * front
  }
}

/** Штанина, низ которой выше щиколотки на столько, не опирается на стопу, см. */
const CROPPED_LEG_CM = 3

/**
 * Заломы штанины: гармошка у щиколотки, под коленом и «усы» у джинсов. Укороченная
 * штанина (низ legBottom выше щиколотки) до стопы не достаёт — гармошки нет.
 */
function legZones(l: Landmarks, fabric: FabricKind, legBottom: number): CreaseZone[] {
  const zones: CreaseZone[] = [
    { facing: 'back', depthCm: DEPTH_CM.knee, weight: bump(l.kneeY + 2, 4), strainRelief: 1 },
  ]
  if (legBottom < l.ankleY + CROPPED_LEG_CM) {
    zones.unshift({
      facing: 'break',
      depthCm: DEPTH_CM.stack,
      weight: rampAbove(l.ankleY, STACK_HEIGHT_CM),
      // Даже узкие джинсы собираются у щиколотки, поэтому натяжение снимает только половину.
      strainRelief: 0.5,
    })
  }
  if (fabric === 'denim') {
    zones.push({
      facing: 'front',
      depthCm: DEPTH_CM.whiskers,
      weight: bump(l.crotchY - 5, 5),
      strainRelief: 1,
    })
  }
  return zones
}

/** Заломы длинного рукава: на сгибе локтя и над манжетой. Короткий рукав гладкий. */
function sleeveZones(l: Landmarks, sleeveBottom: number): CreaseZone[] {
  // Рукав заканчивается выше локтя (футболка) — сгиба под ним нет.
  if (sleeveBottom > l.elbowY - 4) return []
  return [
    { facing: 'front', depthCm: DEPTH_CM.elbow, weight: bump(l.elbowY, 3), strainRelief: 1 },
    {
      facing: 'around',
      depthCm: DEPTH_CM.cuff,
      weight: rampAbove(sleeveBottom, CUFF_HEIGHT_CM),
      strainRelief: 1,
    },
  ]
}

/** Вещи-верх: у них ткань собирается на талии над поясом нижней вещи. */
const TOPS: ReadonlySet<Category> = new Set(['tshirt', 'shirt', 'hoodie', 'jacket'])

/** Зоны заломов детали вещи. Юбки, платья и туловище брюк — без поперечных заломов. */
export function creaseZones(
  category: Category,
  part: GarmentPart,
  landmarks: Landmarks,
  fabric: FabricKind = fabricFor(category),
): CreaseZone[] {
  const bottom = Math.min(...part.rings.map((ring) => ring.y))
  if (part.kind === 'leg') return legZones(landmarks, fabric, bottom)
  if (part.kind === 'sleeve') return sleeveZones(landmarks, bottom)
  if (!TOPS.has(category)) return []
  return [
    {
      facing: 'sides',
      depthCm: DEPTH_CM.waist,
      weight: bump(landmarks.waistY, 6),
      strainRelief: 1,
    },
  ]
}

/**
 * Свободная вещь мнётся на талии сильнее облегающей. Глубина вертикальных складок кольца
 * уже растёт с запасом размера, поэтому служит мерой свободы: 0.3 — у облегающей вещи.
 */
function waistLooseness(ring: LoftRing): number {
  return 0.3 + 0.7 * Math.min(ring.foldDepth / 0.8, 1)
}

/** Глубина заломов кольца по направлениям, см; undefined — заломов нет. */
export function ringCreases(
  ring: LoftRing,
  zones: CreaseZone[],
  fabric: FabricKind,
  isTorso: boolean,
): number[] | undefined {
  const strain = ring.strain ?? 0
  const looseness = isTorso ? waistLooseness(ring) : 1
  const creases = Array.from({ length: CREASE_SEGMENTS }, (_, k) => {
    const angle = (2 * Math.PI * k) / CREASE_SEGMENTS
    return zones.reduce((sum, zone) => {
      const relief = 1 - zone.strainRelief * strain
      return sum + zone.depthCm * zone.weight(ring.y) * facingWeight(zone.facing, angle) * relief
    }, 0)
  })
  const scale = FABRIC_CREASING[fabric] * looseness
  return creases.some((depth) => depth > 1e-3) ? creases.map((depth) => depth * scale) : undefined
}

/** Добавляет поперечные заломы всем деталям вещи; ткань — по категории, если не задана. */
export function addCreases(
  parts: GarmentPart[],
  category: Category,
  landmarks: Landmarks,
  fabric: FabricKind = fabricFor(category),
): GarmentPart[] {
  return parts.map((part) => {
    const zones = creaseZones(category, part, landmarks, fabric)
    if (zones.length === 0) return part
    const isTorso = part.kind === 'torso'
    return {
      ...part,
      rings: part.rings.map((ring) => ({
        ...ring,
        creases: ringCreases(ring, zones, fabric, isTorso),
      })),
    }
  })
}
