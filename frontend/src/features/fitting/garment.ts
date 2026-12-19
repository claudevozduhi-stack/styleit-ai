// Одежда как смещение поверхности манекена наружу на запас из размерной сетки.
// Запас в зоне = (середина диапазона размера − мерка тела) + базовый запас фасона.
// Поэтому больший размер на экране сидит свободнее, а меньший — плотнее, как в жизни.
import type { ClothingCategory } from '../../types/catalog'
import type { BodyZone, Fit, SizeOption } from '../../types/analysis'
import { mixRgb, toRing, type LoftRing, type Rgb } from '../avatar/loft'
import {
  sectionAt,
  sliceSections,
  type BodyModel,
  type Landmarks,
  type Section,
} from '../avatar/sections'
import { FIT_HEX, hexToRgb } from './colors'
import { recenterSection } from './recenter'
import { strainAt, zoneStrains, type ZoneStrain } from './strain'
import { blendUnder, encloseRing, ringPoints } from './enclose'
import { addCreases } from './wrinkles'
import { fabricFor } from './fabric'
import {
  addHemWeight,
  backHangSlopes,
  drapeFor,
  flareScaleFor,
  looseness,
  stiffenFolds,
  type FabricDrape,
} from './drape'
import { garmentLengthFor, specWithLength } from './garmentLength'
import { JOIN_ABOVE_CM, extendLegTop } from './legJoin'
import { specWithRise } from './waistRise'
import { specWithNeckline } from './neckline'
import { sleeveLengthFor, specWithSleeves } from './sleeves'
import { collarKindFor } from './collars'
import { shoulderYoke } from './shoulderYoke'
import { beltEase, cinchSections, isBelted } from './belt'
import {
  cutGirthAt,
  hangLeg,
  legCutFor,
  widenLegSection,
  type LegCut,
  type WidenedLeg,
} from './legCut'

/** Режим раскраски: цвет товара или «тепловая карта» посадки. */
export type ColorMode = 'product' | 'fit'

/** Вид детали: туловище, рукав или штанина. Нужен, чтобы надевать вещи слоями. */
export type GarmentPartKind = 'torso' | 'sleeve' | 'leg'

/** Часть вещи, готовая к построению сетки. */
export interface GarmentPart {
  kind: GarmentPartKind
  rings: LoftRing[]
  capBottom: boolean
  capTop: boolean
  /** Число складок по окружности детали. */
  foldCount: number
  /** Толщина подгиба на открытых краях, см (0 — без подгиба). */
  edgeThickness: number
  /** Купол над верхом детали (у рукава — оката над плечом), в долях радиуса; 0 — нет. */
  domeTop: number
  /** Купол под низом детали (у брюк — шаговый шов между ног), в долях радиуса; 0 — нет. */
  domeBottom: number
  /** Высота пояса на талии (у вещей «с поясом»), см; по ней рисуется пояс с пряжкой. */
  beltY?: number
}

/** Запас в одной зоне сетки на высоте этой зоны на манекене. */
export interface ZoneEase {
  zone: BodyZone
  y: number
  easeCm: number
  fit: Fit
}

/** Минимальный зазор: ткань не уходит внутрь тела, тесная зона показывается «в обтяжку». */
export const MIN_CLEARANCE_CM = 0.8
/** Максимальный показываемый запас, чтобы сильно большой размер не превращался в шар. */
export const MAX_EASE_CM = 30

/** Как кроится вещь: базовый запас фасона и границы по высоте. */
export interface GarmentSpec {
  baseEaseCm: number
  torso: (l: Landmarks, h: number) => [number, number]
  /** Нижний край рукава; null — без рукавов. */
  sleeveBottom: ((l: Landmarks, h: number) => number) | null
  legs: boolean
  /** Низ штанин (укороченные брюки, кюлоты); по умолчанию — щиколотка. */
  legBottom?: (l: Landmarks, h: number) => number
  /**
   * Как быстро рукав сужается от плеча вниз, см контура на см высоты; по умолчанию
   * SLEEVE_DRAPE_SLOPE. У курток меньше: плотный рукав висит прямой трубой.
   */
  sleeveTaper?: number
  /** Юбка или платье: низ расклёшен до этой высоты. */
  hem?: { y: (l: Landmarks, h: number) => number; flare: number }
}

const LONG_SLEEVE = (l: Landmarks) => l.wristY + 1

/** Низ туловищной детали брюк над шагом (доля роста): ниже ткань идёт штанинами. */
const CROTCH_RISE = 0.015

const GARMENT_SPECS: Record<ClothingCategory, GarmentSpec> = {
  tshirt: {
    baseEaseCm: 4,
    torso: (l, h) => [l.hipsY - 0.01 * h, l.neckBaseY],
    sleeveBottom: (l, h) => l.armpitY - 0.06 * h,
    legs: false,
  },
  shirt: {
    baseEaseCm: 6,
    // Горловина рубашки у основания шеи: выше по шее поднимается только стойка воротника.
    torso: (l, h) => [l.crotchY + 0.01 * h, l.neckBaseY + 0.004 * h],
    sleeveBottom: LONG_SLEEVE,
    legs: false,
  },
  hoodie: {
    baseEaseCm: 9,
    torso: (l, h) => [l.hipsY - 0.03 * h, l.neckTopY],
    sleeveBottom: LONG_SLEEVE,
    sleeveTaper: 0.1,
    legs: false,
  },
  jacket: {
    baseEaseCm: 9,
    torso: (l, h) => [l.crotchY - 0.02 * h, l.neckTopY],
    sleeveBottom: LONG_SLEEVE,
    sleeveTaper: 0.07,
    legs: false,
  },
  trousers: {
    baseEaseCm: 4,
    torso: (l, h) => [l.crotchY + CROTCH_RISE * h, l.waistY + 0.005 * h],
    sleeveBottom: null,
    legs: true,
  },
  jeans: {
    baseEaseCm: 3,
    torso: (l, h) => [l.crotchY + CROTCH_RISE * h, l.waistY + 0.005 * h],
    sleeveBottom: null,
    legs: true,
  },
  skirt: {
    baseEaseCm: 4,
    torso: (l, h) => [l.hipsY, l.waistY + 0.005 * h],
    sleeveBottom: null,
    legs: false,
    hem: { y: (l) => l.kneeY + 2, flare: 0.15 },
  },
  dress: {
    baseEaseCm: 5,
    torso: (l) => [l.hipsY, l.shoulderY],
    sleeveBottom: null,
    legs: false,
    hem: { y: (l) => l.kneeY - 2, flare: 0.2 },
  },
}

const ZONE_LANDMARK: Partial<Record<BodyZone, keyof Landmarks>> = {
  chest: 'chestY',
  waist: 'waistY',
  hips: 'hipsY',
}

/** Запас по зонам выбранного размера, отсортированный по высоте. Рост в одежде не участвует. */
export function zoneEases(
  option: SizeOption,
  landmarks: Landmarks,
  baseEaseCm: number,
): ZoneEase[] {
  return option.zones
    .flatMap((zone) => {
      const key = ZONE_LANDMARK[zone.zone]
      if (!key) return []
      const sizeMiddle = (zone.size_min_cm + zone.size_max_cm) / 2
      const easeCm = sizeMiddle - zone.body_cm + baseEaseCm
      return [{ zone: zone.zone, y: landmarks[key], easeCm, fit: zone.fit }]
    })
    .sort((first, second) => first.y - second.y)
}

/** Запас на высоте y: линейно между зонами, за крайними зонами — как у ближайшей. */
export function easeAt(eases: ZoneEase[], y: number, fallbackCm: number): number {
  const first = eases[0]
  const last = eases[eases.length - 1]
  if (!first || !last) return fallbackCm
  if (y <= first.y) return first.easeCm
  if (y >= last.y) return last.easeCm
  const upperIndex = eases.findIndex((ease) => ease.y >= y)
  const upper = eases[upperIndex] as ZoneEase
  const lower = eases[upperIndex - 1] as ZoneEase
  return lower.easeCm + ((upper.easeCm - lower.easeCm) * (y - lower.y)) / (upper.y - lower.y)
}

/** Ограничивает показываемый запас разумными рамками. */
export function clampEase(easeCm: number): number {
  return Math.min(Math.max(easeCm, MIN_CLEARANCE_CM), MAX_EASE_CM)
}

/** Толщина подгиба ткани на подоле, манжетах и горловине, см. */
const FABRIC_EDGE_CM = 0.6

/** Дополнительный обхват подола юбки и платья, чтобы ткань висела вокруг ног, см. */
const SKIRT_LEG_ROOM_CM = 6

/** Глубина складок растёт с запасом: в обтяжку ткань гладкая, свободная вещь собирается в складки. */
const FOLD_PER_EASE_CM = 0.09
const MAX_FOLD_DEPTH_CM = 1.5
/** Складки по окружности: на туловище, на рукавах и штанинах, у юбок и платьев. */
const FOLDS = { torso: 10, limb: 6, skirt: 14 } as const

/** Глубина складок для запаса easeCm: до 2 см запаса складок нет. */
export function foldDepthFor(easeCm: number): number {
  return Math.min(Math.max((easeCm - 2) * FOLD_PER_EASE_CM, 0), MAX_FOLD_DEPTH_CM)
}

/**
 * Наименьший отступ ткани от контура тела, см. Даже самый тесный размер лежит поверх тела:
 * манекен не просвечивает между сечениями и на выпуклостях, а теснота видна по натяжению.
 */
export const RADIAL_CLEARANCE_CM = 0.5

/** Сечение одежды: обхват тела плюс запас; ткань повторяет выпуклости тела. */
function dress(section: Section, easeCm: number): Section {
  const ease = clampEase(easeCm)
  // Контур со скана раздвигается наружу на ease / 2π: периметр растёт ровно на запас.
  const offset = Math.max(ease / (2 * Math.PI), RADIAL_CLEARANCE_CM)
  const radii = section.radii?.map((radius) => radius + offset)
  return { ...section, girth: section.girth + ease, radii }
}

/** Кольцо одежды: сечение с запасом, цвет, складки по запасу и натяжение тесной зоны. */
function dressRing(
  section: Section,
  easeCm: number,
  color: Rgb,
  foldBoost = 1,
  strain = 0,
): LoftRing {
  // Натянутая ткань разглаживается: складки исчезают вместе с ростом натяжения.
  const folds = foldDepthFor(easeCm) * foldBoost * (1 - strain)
  return { ...toRing(dress(section, easeCm), color, folds), strain }
}

/** Цвет кольца: товара или посадки ближайшей зоны с мягким переходом к цвету товара. */
function ringColor(y: number, eases: ZoneEase[], mode: ColorMode, product: Rgb, band: number): Rgb {
  if (mode === 'product') return product
  let nearest: ZoneEase | undefined
  for (const ease of eases) {
    if (!nearest || Math.abs(ease.y - y) < Math.abs(nearest.y - y)) nearest = ease
  }
  if (!nearest) return product
  const weight = Math.max(0, 1 - Math.abs(nearest.y - y) / band)
  return mixRgb(product, hexToRgb(FIT_HEX[nearest.fit]), weight)
}

/**
 * Контур кольца клёша: у бёдер — контур бёдер со скана (без уступа на стыке с туловищем),
 * к подолу всё круглее. Масштаб — под обхват girth. undefined — у бёдер нет скана.
 */
function hemOutline(hips: Section, girth: number, t: number): number[] | undefined {
  const radii = hips.radii
  if (!radii || radii.length === 0) return undefined
  const scale = girth / hips.girth
  const mean = radii.reduce((sum, radius) => sum + radius, 0) / radii.length
  return radii.map((radius) => (mean + (radius - mean) * (1 - t)) * scale)
}

/** Колец расклёшенного низа от бёдер до подола. */
const HEM_RING_COUNT = 6

/**
 * Расклёшенный низ юбки или платья от линии бёдер до подола.
 * Чем ниже кольцо и шире клёш, тем глубже складки — ткань свободно висит.
 */
function hemRings(
  body: BodyModel,
  spec: GarmentSpec,
  eases: ZoneEase[],
  color: (y: number) => Rgb,
  drape: FabricDrape,
): LoftRing[] {
  if (!spec.hem) return []
  // Тяжёлая мягкая ткань опадает и расклёшивается меньше, жёсткая держит форму.
  const hem = { ...spec.hem, flare: spec.hem.flare * flareScaleFor(drape) }
  const { hipsY } = body.landmarks
  const hipsEase = easeAt(eases, hipsY, spec.baseEaseCm)
  // Бёдра — по тому же отвесу от центра груди, что и туловище (см. garmentTorsoSections):
  // верх клёша продолжает контур туловища без уступа.
  const hips = alignedTorsoSection(body, sectionAt(body.parts.torso.sections, hipsY))
  const dressedHips = dress(hips, hipsEase)
  const hipsGirth = dressedHips.girth
  const hemY = hem.y(body.landmarks, body.heightCm)
  return Array.from({ length: HEM_RING_COUNT }, (_, index) => {
    // Кольца чаще у бёдер и реже к подолу: шаг растёт плавно от частых сечений туловища,
    // иначе сплайн между коротким и длинным пролётом даёт перехлёст ткани у бёдер.
    const t = ((HEM_RING_COUNT - index) / HEM_RING_COUNT) ** 2
    const y = hipsY - (hipsY - hemY) * t
    const section: Section = {
      y,
      // Запас под ноги: клёш не должен касаться бёдер при шаге.
      girth: hipsGirth * (1 + hem.flare * t) + SKIRT_LEG_ROOM_CM * t,
      depthRatio: 0.8,
      centerX: 0,
      centerZ: hips.centerZ,
      radii: hemOutline(dressedHips, hipsGirth * (1 + hem.flare * t) + SKIRT_LEG_ROOM_CM * t, t),
    }
    const ring = toRing(section, color(y), foldDepthFor(hipsEase) + hem.flare * 6 * t)
    const clearance = Math.max(clampEase(hipsEase) / (2 * Math.PI), RADIAL_CLEARANCE_CM)
    return encloseRing(ring, bodyRingsAt(body, y), clearance)
  })
}

/** Кольца тела на высоте y: туловище и ноги, если сечение там есть (для юбки поверх ног). */
function bodyRingsAt(body: BodyModel, y: number): LoftRing[] {
  const { torso, leftLeg, rightLeg } = body.parts
  return [torso, leftLeg, rightLeg].flatMap((part) => {
    const first = part.sections[0]
    const last = part.sections[part.sections.length - 1]
    if (!first || !last || y < first.y || y > last.y) return []
    return [toRing(sectionAt(part.sections, y), [0, 0, 0])]
  })
}

/** Купол шагового шва брюк в долях радиуса низа туловищной детали. */
const CROTCH_DOME = 0.5

/** Купол оката рукава: ткань закрывает круглое плечо так же, как купол руки манекена. */
const SLEEVE_HEAD_DOME = 0.35

/** Где мерить обхват бедра для кроя штанины: на столько см ниже шага. */
const THIGH_BELOW_CROTCH_CM = 3

/**
 * Насколько быстро рукав может сужаться вниз от плеча, см контура на см высоты: ткань
 * свисает с дельтовидной мышцы и бицепса, а не повторяет их рельеф. При большем наклоне
 * рукав облегал бицепс и предплечье, и руки в одежде выглядели «накачанными».
 */
export const SLEEVE_DRAPE_SLOPE = 0.12

/** Рукав сверху вниз сужается не круче slope (только сечения со скана). */
export function hangSleeve(sections: Section[], slope = SLEEVE_DRAPE_SLOPE): Section[] {
  const result = [...sections]
  for (let index = result.length - 2; index >= 0; index -= 1) {
    const section = result[index] as Section
    const aboveRadii = (result[index + 1] as Section).radii
    if (!section.radii || !aboveRadii || aboveRadii.length !== section.radii.length) continue
    const drop = slope * ((result[index + 1] as Section).y - section.y)
    const radii = section.radii.map((radius, k) =>
      Math.max(radius, (aboveRadii[k] as number) - drop),
    )
    // Обхват растёт вместе с контуром: запас и натяжение считаются от нового сечения.
    const grown = radii.reduce((sum, radius) => sum + radius, 0) / radii.length
    const own = section.radii.reduce((sum, radius) => sum + radius, 0) / radii.length
    result[index] = { ...section, radii, girth: section.girth * (grown / own) }
  }
  return result
}

/** Рукава или штанины: запас фасона плюс доля запаса соседней зоны туловища. */
function limbParts(
  body: BodyModel,
  spec: GarmentSpec,
  eases: ZoneEase[],
  color: Rgb,
  strains: ZoneStrain[],
  legCut: LegCut = 'skinny',
): GarmentPart[] {
  const l = body.landmarks
  const h = body.heightCm
  const parts: GarmentPart[] = []
  const make = (
    kind: GarmentPartKind,
    sections: Section[],
    easeFor: (y: number) => number,
    strainFor: (y: number) => number,
    domeTop = 0,
    shape: (section: Section, easeCm: number) => WidenedLeg = (section) => ({
      section,
      foldBoost: 1,
    }),
  ): GarmentPart => ({
    kind,
    rings: sections.map((section) => {
      const ease = easeFor(section.y)
      const shaped = shape(section, ease)
      return dressRing(shaped.section, ease, color, shaped.foldBoost, strainFor(section.y))
    }),
    capBottom: false,
    capTop: domeTop > 0,
    foldCount: FOLDS.limb,
    edgeThickness: FABRIC_EDGE_CM,
    domeTop,
    domeBottom: 0,
  })
  if (spec.sleeveBottom) {
    const bottom = spec.sleeveBottom(l, h)
    const sleeveEase = spec.baseEaseCm * 0.6 + Math.max(easeAt(eases, l.chestY, 0), 0) * 0.2
    for (const arm of [body.parts.leftArm, body.parts.rightArm]) {
      // Рукав доходит до верха руки и закрывается окатом поверх плеча.
      const top = arm.sections[arm.sections.length - 1]?.y ?? l.shoulderY
      // Рукав свисает с плеча и не облегает мышцы руки (см. hangSleeve).
      const sections = hangSleeve(sliceSections(arm.sections, bottom, top), spec.sleeveTaper)
      // Тесная грудь тянет и рукав, но слабее.
      const sleeveStrain = strainAt(strains, l.chestY) * 0.5
      parts.push(
        make(
          'sleeve',
          sections,
          () => sleeveEase,
          () => sleeveStrain,
          SLEEVE_HEAD_DOME,
        ),
      )
    }
  }
  if (spec.legs) {
    const hipsEase = Math.max(easeAt(eases, l.hipsY, spec.baseEaseCm), 0)
    // Свободные бёдра переходят в широкий верх штанины и плавно сходят к щиколотке.
    const legEase = (y: number) => {
      const t = Math.min(Math.max((y - l.ankleY) / (l.crotchY - l.ankleY), 0), 1)
      return spec.baseEaseCm * 0.6 + hipsEase * 0.45 * t * t
    }
    for (const leg of [body.parts.leftLeg, body.parts.rightLeg]) {
      // Штанина доходит до верха бедра и закрыта плоско: верх спрятан под туловищной деталью.
      const legTop = leg.sections[leg.sections.length - 1]?.y ?? l.crotchY
      // Тесные бёдра тянут верх штанины, к колену натяжение сходит на нет.
      const legStrain = (y: number) =>
        strainAt(strains, l.hipsY) * Math.min(Math.max((y - l.kneeY) / (l.crotchY - l.kneeY), 0), 1)
      // Крой: ниже бедра штанина расширяется до ширины фасона и висит, а не облегает икру.
      const thighY = l.crotchY - THIGH_BELOW_CROTCH_CM
      const reference = {
        thighY,
        thighGirth: sectionAt(leg.sections, thighY).girth,
        kneeY: l.kneeY,
        ankleY: l.ankleY,
      }
      // Штанина заходит на низ туловищной части брюк и ложится на него без уступа.
      const sections = extendLegTop(
        sliceSections(leg.sections, spec.legBottom?.(l, h) ?? l.ankleY, legTop),
        l.crotchY + CROTCH_RISE * h + JOIN_ABOVE_CM,
      )
      const widened = sections.map((section) =>
        widenLegSection(section, cutGirthAt(legCut, reference, section.y), legEase(section.y)),
      )
      // Расширенная по крою штанина ещё и свисает с бедра: без волн по рельефу ноги.
      const hung = hangLeg(widened.map((each) => each.section))
      const foldBoost = new Map(
        hung.map((section, index) => [section, widened[index]?.foldBoost ?? 1]),
      )
      const part = make('leg', hung, legEase, legStrain, 0, (section) => ({
        section,
        foldBoost: foldBoost.get(section) ?? 1,
      }))
      parts.push({ ...part, capTop: true })
    }
  }
  return parts
}

/**
 * Насколько быстро ткань может прижиматься к телу ниже груди, см контура на см высоты:
 * ткань не облегает впадину под грудью, а свисает с неё и плавно подходит к талии. Это
 * значение — для самой мягкой ткани; жёсткая (кожа, деним) и свободная вещь висят почти
 * отвесно, без тёмной полосы на талии, где ткань уходила внутрь.
 */
const DRAPE_SLOPE = 0.5
/** Какую долю наклона снимают жёсткость ткани (при жёсткости 1) и свобода вещи. */
const DRAPE_STIFF_SHARE = 0.65
const DRAPE_LOOSE_SHARE = 0.4

/** Наклон, с которым ткань подходит к телу ниже груди, для ткани drape и свободы hang. */
export function drapeSlope(drape: FabricDrape, hang: number): number {
  return DRAPE_SLOPE * (1 - DRAPE_STIFF_SHARE * drape.stiffness) * (1 - DRAPE_LOOSE_SHARE * hang)
}

/**
 * Ниже груди контур сужается не круче DRAPE_SLOPE (только у сечений со скана).
 * hang — 0..1, насколько свободная вещь висит сзади отвесно (см. backHangSlopes).
 */
function drapeBelowChest(
  sections: Section[],
  chestY: number,
  drape: FabricDrape,
  hang: number,
): Section[] {
  const result = [...sections]
  for (let index = result.length - 2; index >= 0; index -= 1) {
    const section = result[index] as Section
    const above = result[index + 1] as Section
    if (above.y > chestY + 0.5 || !section.radii || !above.radii) continue
    const drop = drapeSlope(drape, hang) * (above.y - section.y)
    const aboveRadii = above.radii
    const slopes = backHangSlopes(section.radii.length, drape, hang)
    result[index] = {
      ...section,
      radii: section.radii.map((radius, k) =>
        Math.max(radius, (aboveRadii[k] as number) - drop * (slopes[k] as number)),
      ),
    }
  }
  return result
}

/**
 * Сечение туловища ниже груди с радиусами от центра груди: ткань висит по одному отвесу и
 * не заходит во впадину талии спереди, куда уходит центр сечения из-за прогиба поясницы.
 */
function alignedTorsoSection(body: BodyModel, section: Section): Section {
  const chest = sectionAt(body.parts.torso.sections, body.landmarks.chestY)
  if (section.y >= chest.y) return section
  return recenterSection(section, chest.centerX, chest.centerZ ?? 0)
}

/**
 * Сечения тела под туловищной деталью. Ниже линии бёдер ткань висит прямо, а не повторяет
 * сужение тела между ног, поэтому сечения не уже бёдер. У брюк деталь заканчивается чуть
 * выше шага куполом шагового шва и закрывает верх штанин.
 */
function garmentTorsoSections(
  body: BodyModel,
  bottom: number,
  top: number,
  drape: FabricDrape,
  hang: number,
): Section[] {
  const sections = sliceSections(body.parts.torso.sections, bottom, top)
  const hips = sectionAt(body.parts.torso.sections, body.landmarks.hipsY)
  const hanging = sections.map((section) => {
    if (section.y >= hips.y) return section
    return section.girth < hips.girth
      ? {
          ...section,
          girth: hips.girth,
          depthRatio: hips.depthRatio,
          features: hips.features,
          centerX: hips.centerX,
          centerZ: hips.centerZ,
          radii: hips.radii,
        }
      : section
  })
  // Ниже груди контуры меряются от центра груди (alignedTorsoSection).
  const aligned = hanging.map((section) => alignedTorsoSection(body, section))
  const smooth = smoothRadii(drapeBelowChest(aligned, body.landmarks.chestY, drape, hang))
  // Сглаживание не должно срезать выпуклости тела: контур не уже исходного сечения.
  return smooth.map((section, index) => {
    const original = aligned[index]?.radii
    if (!section.radii || !original) return section
    return {
      ...section,
      radii: section.radii.map((radius, k) => Math.max(radius, original[k] as number)),
    }
  })
}

/** Сколько раз сглаживать контур по высоте: ткань не повторяет мелкие перепады тела. */
const SMOOTH_PASSES = 6

/** Сглаживает контуры сечений со скана по высоте (крайние сечения не трогаются). */
function smoothRadii(sections: Section[]): Section[] {
  let current = sections
  for (let pass = 0; pass < SMOOTH_PASSES; pass += 1) {
    const previous = current
    current = previous.map((section, index) => {
      const below = previous[index - 1]?.radii
      const above = previous[index + 1]?.radii
      if (!section.radii || !below || !above) return section
      return {
        ...section,
        radii: section.radii.map(
          (radius, k) => 0.25 * (below[k] as number) + 0.5 * radius + 0.25 * (above[k] as number),
        ),
      }
    })
  }
  return current
}

/** На какой высоте (доля роста) верх штанины расширяется до края туловищной части брюк. */
const LEG_JOIN_SHARE = 0.04

/**
 * Верх каждой штанины расширяется до своей половины нижнего края туловищной части брюк:
 * край туловищной части не торчит над ногой ступенькой, а шаговый шов остаётся между ног.
 */
function joinLegsToTorso(
  limbs: GarmentPart[],
  torso: GarmentPart,
  heightCm: number,
): GarmentPart[] {
  const bottom = torso.rings.reduce<LoftRing | undefined>(
    (lowest, ring) => (!lowest || ring.y < lowest.y ? ring : lowest),
    undefined,
  )
  if (!bottom) return limbs
  const edge = ringPoints(bottom, bottom.foldDepth)
  return limbs.map((part) => {
    if (part.kind !== 'leg') return part
    const side = Math.sign(part.rings[0]?.centerX ?? 0)
    const cover = edge.filter((point) => point[0] * side >= 0)
    return { ...part, rings: blendUnder(part.rings, cover, bottom.y, LEG_JOIN_SHARE * heightCm) }
  })
}

/** У верха с рукавами плечо детали доходит до верха рук (см. shoulderYoke). */
function withYoke(body: BodyModel, spec: GarmentSpec, sections: Section[]): Section[] {
  return spec.sleeveBottom ? shoulderYoke(body, sections) : sections
}

/** Строит вещь выбранного размера на манекене; ткань (вес, жёсткость) — по названию товара. */
export function buildGarment(
  body: BodyModel,
  category: ClothingCategory,
  option: SizeOption,
  colorHex: string,
  mode: ColorMode,
  title = '',
): GarmentPart[] {
  const spec = specWithRise(
    specWithSleeves(
      specWithNeckline(
        specWithLength(GARMENT_SPECS[category], garmentLengthFor(category, title)),
        category,
        title,
        collarKindFor(category, title),
      ),
      sleeveLengthFor(category, title),
    ),
    category,
    title,
  )
  const fabric = fabricFor(category, title)
  const drape = drapeFor(fabric)
  const eases = zoneEases(option, body.landmarks, spec.baseEaseCm)
  // Свободная спина висит отвесно только у верха и платья: низ начинается ниже груди.
  const isTop = !spec.legs && category !== 'skirt'
  const hang = isTop ? looseness(easeAt(eases, body.landmarks.chestY, spec.baseEaseCm)) : 0
  const strains = zoneStrains(option, body.landmarks)
  const product = hexToRgb(colorHex)
  const band = 0.06 * body.heightCm
  const [bottom, top] = spec.torso(body.landmarks, body.heightCm)
  const colorAt = (y: number) => ringColor(y, eases, mode, product, band)
  // У низа вещи складки глубже: ткань там ничем не удержана.
  const hemBoost = (y: number) => (spec.legs ? 1 : 1 + 0.6 * Math.exp(-(y - bottom) / band))
  // Пояс на талии стягивает ткань: контур и запас у талии подходят к телу.
  const belted = isBelted(category, title)
  const shaped = withYoke(body, spec, garmentTorsoSections(body, bottom, top, drape, hang))
  const torsoSections = belted ? cinchSections(body, shaped) : shaped
  const torsoEase = (y: number) => {
    const ease = easeAt(eases, y, spec.baseEaseCm)
    return belted ? beltEase(ease, y, body.landmarks.waistY) : ease
  }
  const torsoPart: GarmentPart = {
    kind: 'torso',
    rings: [
      ...hemRings(body, spec, eases, colorAt, drape),
      ...torsoSections.map((section) =>
        dressRing(
          section,
          torsoEase(section.y),
          colorAt(section.y),
          hemBoost(section.y),
          strainAt(strains, section.y),
        ),
      ),
    ],
    // У брюк низ туловищной детали закрыт куполом шагового шва: между ног нет просвета.
    capBottom: spec.legs,
    capTop: false,
    foldCount: spec.hem ? FOLDS.skirt : FOLDS.torso,
    edgeThickness: FABRIC_EDGE_CM,
    domeTop: 0,
    domeBottom: spec.legs ? CROTCH_DOME : 0,
    ...(belted ? { beltY: body.landmarks.waistY } : {}),
  }
  // Рукава и штанины вне зон сетки, поэтому всегда в цвете товара.
  const limbs = limbParts(body, spec, eases, product, strains, legCutFor(category, title))
  const parts = [
    torsoPart,
    ...(spec.legs ? joinLegsToTorso(limbs, torsoPart, body.heightCm) : limbs),
  ]
  // Вес ткани тянет вниз свободные края, жёсткость делает складки реже и мельче.
  const weighted = stiffenFolds(addHemWeight(parts, category, drape), drape)
  // Поперечные заломы там, где ткань мнётся в жизни: щиколотки, колени, локти, талия.
  return addCreases(weighted, category, body.landmarks, fabric)
}
