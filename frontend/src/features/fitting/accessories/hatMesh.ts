// Головной убор на голове манекена: шапка (с отворотом, в рубчик или гладкая), бейсболка,
// плоская кепка или берет. Кольца идут от околыша до макушки и охватывают голову и
// причёску с небольшим зазором, сверху — скруглённый купол. У кепок спереди козырёк.
// Чистые функции без three.js; координаты в сантиметрах.
import { DEFAULT_LOFT, loftMesh, type LoftRing, type MeshData, type Rgb } from '../../avatar/loft'
import { convexHull, radialProfile, type Point2 } from '../../avatar/meshSlice'
import { NO_FEATURES } from '../../avatar/profile'
import { sectionAt, type BodyModel } from '../../avatar/sections'
import { toRing } from '../../avatar/loft'
import { hexToRgb } from '../colors'
import { ENCLOSE_SEGMENTS, ringPoints } from '../enclose'
import type { Vec3 } from '../footShape'
import {
  hatKindFor,
  isRibbed,
  type AccessoryPiece,
  type HatKind,
  type SceneAccessory,
} from './accessoryKinds'
import { ringsMesh } from './sweep'
import { ringPointAt } from './surface'

/** Высота головы в долях роста (от подбородка до макушки). */
const HEAD_SHARE = 0.13
/** Колец от околыша до начала купола. */
const HAT_RINGS = 9

/** Крой головного убора: где околыш, сколько воздуха внутри, высота купола и козырёк. */
interface HatCut {
  /** Околыш ниже макушки на эту долю высоты головы. */
  bandDrop: number
  /** Зазор по бокам, см. */
  slackCm: number
  /** Зазор над макушкой, см. */
  crownSlackCm: number
  /** Расширение кверху (берет), доля радиуса в середине высоты. */
  puff: number
  /** Длина козырька спереди, см (0 — без козырька), и его наклон вниз (доля длины). */
  visorCm: number
  visorTilt: number
}

const HAT_CUTS: Record<HatKind, HatCut> = {
  beanie: { bandDrop: 0.44, slackCm: 0.5, crownSlackCm: 1.4, puff: 0, visorCm: 0, visorTilt: 0 },
  cap: { bandDrop: 0.42, slackCm: 0.35, crownSlackCm: 0.8, puff: 0, visorCm: 7, visorTilt: 0.12 },
  flatCap: {
    bandDrop: 0.4,
    slackCm: 0.45,
    crownSlackCm: 0.2,
    puff: 0.06,
    visorCm: 4.5,
    visorTilt: 0.32,
  },
  beret: { bandDrop: 0.36, slackCm: 0.35, crownSlackCm: 0.3, puff: 0.34, visorCm: 0, visorTilt: 0 },
}

/** Шероховатость по материалу из названия: кожа и вощёный хлопок блестят, вязка матовая. */
export function hatRoughness(title: string): number {
  if (/кож/i.test(title)) return 0.42
  if (/вощ[её]н/i.test(title)) return 0.55
  if (/фланел|шерст|кашемир/i.test(title)) return 0.95
  return 0.85
}

/** Опора головного убора: голова тела и вершины причёски (если она есть). */
export interface HeadSupport {
  body: BodyModel
  /** Вершины сеток причёски, см; пусто — голова без волос. */
  hair: readonly Float32Array[]
}

/** Верх головы: макушка тела или верх причёски, если он выше. */
function crownY(support: HeadSupport): number {
  let top = support.body.heightCm
  for (const positions of support.hair) {
    for (let index = 1; index < positions.length; index += 3) {
      top = Math.max(top, positions[index] as number)
    }
  }
  return top
}

/** Точки причёски в слое высот [y - 1, y + 1] в плоскости XZ. */
function hairPointsNear(hair: readonly Float32Array[], y: number): Point2[] {
  const points: Point2[] = []
  for (const positions of hair) {
    for (let index = 0; index < positions.length; index += 3) {
      if (Math.abs((positions[index + 1] as number) - y) <= 1) {
        points.push([positions[index] as number, positions[index + 2] as number])
      }
    }
  }
  return points
}

/** Кольцо на высоте y, которое охватывает голову и причёску с зазором slackCm. */
function headRing(support: HeadSupport, y: number, slackCm: number, color: Rgb): LoftRing {
  const head = toRing(sectionAt(support.body.parts.head.sections, y), color)
  const center: Point2 = [head.centerX, head.centerZ]
  const points = [
    ...ringPoints(head, slackCm),
    ...hairPointsNear(support.hair, y).map(([x, z]): Point2 => {
      const dx = x - center[0]
      const dz = z - center[1]
      const length = Math.hypot(dx, dz) || 1
      return [x + (dx / length) * slackCm, z + (dz / length) * slackCm]
    }),
  ]
  const radii = radialProfile(convexHull(points), center, ENCLOSE_SEGMENTS)
  const mean = radii.reduce((sum, radius) => sum + radius, 0) / radii.length
  return { ...head, a: mean, b: mean, radii, features: NO_FEATURES, foldDepth: 0 }
}

/** Кольца головного убора снизу вверх: нижнее кольцо не уже верхних, как у настоящего убора. */
function hatRings(support: HeadSupport, cut: HatCut, color: Rgb, foldDepth: number): LoftRing[] {
  const headCm = HEAD_SHARE * support.body.heightCm
  const crown = crownY(support)
  const bandY = crown - cut.bandDrop * headCm
  const topY = crown - 0.1 * headCm
  const rings = Array.from({ length: HAT_RINGS }, (_, index) => {
    const t = index / (HAT_RINGS - 1)
    const ring = headRing(support, bandY + (topY - bandY) * t, cut.slackCm, color)
    const scale = 1 + cut.puff * Math.sin(Math.PI * Math.min(t * 1.25, 1))
    return { ...ring, radii: (ring.radii as number[]).map((r) => r * scale), foldDepth }
  })
  // Сверху вниз: каждое кольцо не меньше следующего над ним (кроме расклёшенного берета).
  for (let index = rings.length - 2; index >= 0 && cut.puff === 0; index -= 1) {
    const ring = rings[index] as LoftRing
    const above = (rings[index + 1] as LoftRing).radii as number[]
    ring.radii = (ring.radii as number[]).map((radius, k) => Math.max(radius, above[k] as number))
  }
  return rings
}

/** Средний радиус кольца. */
function meanRadius(ring: LoftRing): number {
  const radii = ring.radii ?? [ring.a]
  return radii.reduce((sum, radius) => sum + radius, 0) / radii.length
}

/** Купол: высота над верхним кольцом в долях его радиуса, чтобы накрыть макушку с зазором. */
function domeShare(support: HeadSupport, rings: LoftRing[], cut: HatCut): number {
  const top = rings[rings.length - 1] as LoftRing
  const rise = crownY(support) + cut.crownSlackCm - top.y
  return Math.min(Math.max(rise / meanRadius(top), 0.2), 1.2)
}

/** Отворот шапки: широкая полоса поверх низа шапки. */
function cuffMesh(rings: LoftRing[]): MeshData {
  const band = rings.slice(0, 3).map((ring) => ({
    ...ring,
    radii: (ring.radii as number[]).map((radius) => radius + 0.45),
    foldDepth: 0,
  }))
  return loftMesh(band, { ...DEFAULT_LOFT, edgeThickness: 0.4 })
}

/** Точек в сечении козырька. */
const VISOR_POINTS = 16
/** Станций козырька поперёк и его полуугол охвата спереди (рад). */
const VISOR_STATIONS = 15
const VISOR_HALF_ANGLE = 0.95

/**
 * Козырёк: тонкая пластина от околыша вперёд, короче к бокам и чуть изогнута вниз. Каждая
 * станция — вытянутое скруглённое сечение от края околыша до кончика козырька.
 */
function visorMesh(band: LoftRing, cut: HatCut, color: Rgb): MeshData {
  const rings = Array.from({ length: VISOR_STATIONS }, (_, station) => {
    const share = (2 * station) / (VISOR_STATIONS - 1) - 1
    const angle = Math.PI / 2 + share * VISOR_HALF_ANGLE
    const base = ringPointAt(band, angle, 0.1)
    const length = Math.max(cut.visorCm * Math.sqrt(Math.max(Math.cos(share * 1.45), 0)), 0.8)
    // Козырёк смотрит вперёд, а не по радиусу: у боков он поворачивает к носу.
    const direction: Vec3 = [Math.cos(angle) * 0.35, -cut.visorTilt, 1]
    const norm = Math.hypot(...direction)
    const forward: Vec3 = [direction[0] / norm, direction[1] / norm, direction[2] / norm]
    const droop = 0.9 * share * share
    return Array.from({ length: VISOR_POINTS }, (_, k): Vec3 => {
      const theta = (2 * Math.PI * k) / VISOR_POINTS
      const along = (1 + Math.cos(theta)) * 0.5 * length
      const up = Math.sin(theta) * 0.22
      return [
        base[0] + forward[0] * along,
        base[1] + forward[1] * along + up - droop * (along / Math.max(length, 0.1)),
        base[2] + forward[2] * along,
      ]
    })
  })
  return ringsMesh(rings, color)
}

/** Детали головного убора на голове манекена. */
export function hatPieces(support: HeadSupport, hat: SceneAccessory): AccessoryPiece[] {
  const kind = hatKindFor(hat.title)
  const cut = HAT_CUTS[kind]
  const color = hexToRgb(hat.colorHex)
  const roughness = hatRoughness(hat.title)
  const ribbed = kind === 'beanie' && isRibbed(hat.title)
  const rings = hatRings(support, cut, color, ribbed ? 0.14 : 0)
  const crown = loftMesh(rings, {
    ...DEFAULT_LOFT,
    capTop: true,
    domeTop: domeShare(support, rings, cut),
    foldCount: ribbed ? 72 : 0,
    edgeThickness: 0.35,
  })
  const pieces: AccessoryPiece[] = [{ data: crown, roughness, metalness: 0 }]
  if (kind === 'beanie') pieces.push({ data: cuffMesh(rings), roughness, metalness: 0 })
  if (cut.visorCm > 0) {
    pieces.push({ data: visorMesh(rings[0] as LoftRing, cut, color), roughness, metalness: 0 })
  }
  return pieces
}
