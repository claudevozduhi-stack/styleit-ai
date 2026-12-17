// Вес и жёсткость ткани: подол свободной вещи тянется вниз (сзади сильнее), низ брюк
// ложится на пятку, свободная спина висит отвесно с лопаток, а деним и кожа держат форму
// и собираются в редкие широкие складки, тогда как трикотаж мягко опадает.
// Модуль только считает числа для колец деталей (LoftRing.sag, складки, клёш);
// смещение вершин сетки делает avatar/loftGrid.ts. Чистые функции без three.js.
import type { ClothingCategory as Category } from '../../types/catalog'
import type { LoftRing } from '../avatar/loft'
import type { FabricKind } from './fabric'
import type { GarmentPart } from './garment'
import { CREASE_SEGMENTS, rampAbove } from './wrinkles'

/** Как ткань ведёт себя под своим весом. Оба числа 0..1. */
export interface FabricDrape {
  /** Вес: насколько ткань тянется вниз и опадает (кожа и шерсть тяжелее рубашечной ткани). */
  weight: number
  /** Жёсткость: насколько ткань держит форму и сопротивляется провисанию и складкам. */
  stiffness: number
}

export const FABRIC_DRAPE: Record<FabricKind, FabricDrape> = {
  knit: { weight: 0.75, stiffness: 0.15 },
  woven: { weight: 0.5, stiffness: 0.45 },
  denim: { weight: 0.85, stiffness: 0.8 },
  wool: { weight: 0.9, stiffness: 0.55 },
  leather: { weight: 1, stiffness: 0.95 },
}

/** Свойства веса и жёсткости ткани. */
export function drapeFor(fabric: FabricKind): FabricDrape {
  return FABRIC_DRAPE[fabric]
}

/**
 * Насколько вещь свободна, 0..1, по запасу на груди (у низа — на бёдрах), см:
 * до 2 см запаса вещь облегает, от 12 см — свободна полностью.
 */
export function looseness(easeCm: number): number {
  return Math.min(Math.max((easeCm - 2) / 10, 0), 1)
}

/** Множитель глубины вертикальных складок: жёсткая ткань мнётся мельче. */
export function foldScaleFor(drape: FabricDrape): number {
  return 1.1 - 0.5 * drape.stiffness
}

/** Число складок по окружности: жёсткая ткань собирается в редкие широкие складки. */
export function foldCountFor(baseCount: number, drape: FabricDrape): number {
  return Math.max(Math.round(baseCount * (1.15 - 0.45 * drape.stiffness)), 3)
}

/** Множитель клёша юбки и платья: тяжёлая мягкая ткань опадает, жёсткая держит форму. */
export function flareScaleFor(drape: FabricDrape): number {
  return 1 - 0.5 * drape.weight * (1 - drape.stiffness)
}

/** Насколько спина выпрямляется у свободной вещи из самой мягкой и самой жёсткой ткани. */
const BACK_HANG_SOFT = 0.7
const BACK_HANG_STIFF = 0.95

/** Вес задней стороны: 1 — прямо сзади (−Z), 0.25 — на боках, 0 — спереди. */
function backShare(angle: number): number {
  const back = 0.5 * (1 - Math.sin(angle))
  return back * back
}

/**
 * Множители допустимого сужения контура ниже груди по направлениям (count штук, с +X к +Z).
 * Сзади свободная вещь висит с лопаток почти отвесно и не заходит в прогиб поясницы:
 * тем прямее, чем она свободнее и жёстче. Спереди ткань ложится как раньше.
 */
export function backHangSlopes(count: number, drape: FabricDrape, loose: number): number[] {
  const hang = loose * (BACK_HANG_SOFT + (BACK_HANG_STIFF - BACK_HANG_SOFT) * drape.stiffness)
  return Array.from({ length: count }, (_, k) => 1 - hang * backShare((2 * Math.PI * k) / count))
}

/** Где и насколько опускается свободный край детали. */
interface HemWeight {
  /** Наибольшее опускание, см, до множителей ткани и свободы. */
  dropCm: number
  /** На какую высоту над краем доходит провисание, см. */
  reachCm: number
  /** Доля опускания по направлению: сзади больше, спереди меньше. */
  facing: (angle: number) => number
}

/** Подол верха: сзади ткань свисает с лопаток и опускается ниже, чем спереди. */
const TOP_HEM: HemWeight = {
  dropCm: 2.5,
  reachCm: 14,
  facing: (angle) => 0.75 - 0.25 * Math.sin(angle),
}
/** Подол юбки и платья: опускается почти равномерно, сзади чуть ниже из-за ягодиц. */
const SKIRT_HEM: HemWeight = {
  dropCm: 2.2,
  reachCm: 18,
  facing: (angle) => 0.9 - 0.1 * Math.sin(angle),
}
/** Низ штанины: сзади ложится на пятку, спереди почти не опускается. */
const LEG_HEM: HemWeight = {
  dropCm: 1.8,
  reachCm: 7,
  facing: (angle) => 0.55 - 0.45 * Math.sin(angle),
}

/** Какой край у детали свободен и как он провисает; null — края, который может висеть, нет. */
function hemWeightFor(part: GarmentPart, category: Category): HemWeight | null {
  if (part.kind === 'leg') return LEG_HEM
  if (part.kind !== 'torso' || part.capBottom) return null
  return category === 'skirt' || category === 'dress' ? SKIRT_HEM : TOP_HEM
}

/**
 * Свобода у края по глубине вертикальных складок нижнего кольца (она растёт с запасом):
 * даже облегающий подол чуть тянется вниз, свободный — в полную силу.
 */
function edgeLooseness(ring: LoftRing): number {
  return 0.2 + 0.8 * Math.min(ring.foldDepth / 0.8, 1)
}

/** Опускание кольца по направлениям, см; undefined — кольцо не провисает. */
export function ringSag(
  ring: LoftRing,
  edgeY: number,
  hem: HemWeight,
  amountCm: number,
): number[] | undefined {
  const share = rampAbove(edgeY, hem.reachCm)(ring.y)
  // Натянутая ткань держится на теле и не провисает.
  const relief = 1 - (ring.strain ?? 0)
  const depth = amountCm * share * relief
  if (depth <= 1e-3) return undefined
  return Array.from(
    { length: CREASE_SEGMENTS },
    (_, k) => depth * hem.facing((2 * Math.PI * k) / CREASE_SEGMENTS),
  )
}

/** Опускание края детали из ткани drape, см (до доли по направлению). */
export function hemDropCm(part: GarmentPart, category: Category, drape: FabricDrape): number {
  const hem = hemWeightFor(part, category)
  const bottom = part.rings.reduce<LoftRing | undefined>(
    (lowest, ring) => (!lowest || ring.y < lowest.y ? ring : lowest),
    undefined,
  )
  if (!hem || !bottom) return 0
  // Низ штанины ложится на обувь при любой ширине; у верха и юбки провисает свободная ткань.
  const loose = part.kind === 'leg' ? 1 : edgeLooseness(bottom)
  // Жёсткая ткань держит форму и провисает меньше, чем можно ждать по её весу.
  return hem.dropCm * drape.weight * (1 - 0.6 * drape.stiffness) * loose
}

/** Тянет вниз свободные края деталей вещи: подол, низ юбки и штанин. */
export function addHemWeight(
  parts: GarmentPart[],
  category: Category,
  drape: FabricDrape,
): GarmentPart[] {
  return parts.map((part) => {
    const hem = hemWeightFor(part, category)
    const amount = hemDropCm(part, category, drape)
    if (!hem || amount <= 0) return part
    const edgeY = Math.min(...part.rings.map((ring) => ring.y))
    return {
      ...part,
      rings: part.rings.map((ring) => ({ ...ring, sag: ringSag(ring, edgeY, hem, amount) })),
    }
  })
}

/** Жёсткость ткани в складках: деним и кожа мнутся реже, шире и мельче трикотажа. */
export function stiffenFolds(parts: GarmentPart[], drape: FabricDrape): GarmentPart[] {
  const scale = foldScaleFor(drape)
  return parts.map((part) => ({
    ...part,
    foldCount: foldCountFor(part.foldCount, drape),
    rings: part.rings.map((ring) => ({ ...ring, foldDepth: ring.foldDepth * scale })),
  }))
}
