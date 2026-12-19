// Ремень поверх надетых вещей: жёсткая полоса по линии пояса брюк, юбки или по талии
// платья, с пряжкой спереди. Цепочка — металлическая, без пряжки.
// Чистые функции без three.js; координаты в сантиметрах.
import { DEFAULT_LOFT, loftMesh, type LoftRing, type MeshData, type Rgb } from '../../avatar/loft'
import type { BodyModel } from '../../avatar/sections'
import { hexToRgb } from '../colors'
import type { GarmentPart } from '../garment'
import type { Vec3 } from '../footShape'
import {
  beltKindFor,
  hardwareHex,
  type AccessoryPiece,
  type BeltKind,
  type SceneAccessory,
} from './accessoryKinds'
import { ringsMesh, superellipse } from './sweep'
import { outerRing, ringPointAt } from './surface'

/** Ширина полосы, см, шероховатость и металл по виду ремня. */
const BELT_LOOK: Record<BeltKind, { widthCm: number; roughness: number; metalness: number }> = {
  regular: { widthCm: 3.5, roughness: 0.4, metalness: 0 },
  thin: { widthCm: 1.8, roughness: 0.42, metalness: 0 },
  chain: { widthCm: 1.2, roughness: 0.3, metalness: 1 },
  braided: { widthCm: 3.3, roughness: 0.8, metalness: 0 },
}

/** Зазор ремня над тканью, см: ремень лежит на вещи, а не в ней. */
const BELT_GAP_CM = 0.3

/**
 * Кольца ремня: на каждой высоте полосы контур поверх тела и вещей, затем по каждому
 * направлению берётся наибольший — жёсткая полоса не повторяет мелкий рельеф ткани.
 */
function beltRings(
  body: BodyModel,
  worn: readonly GarmentPart[],
  y: number,
  widthCm: number,
  color: Rgb,
): LoftRing[] {
  const levels = [y - widthCm / 2, y, y + widthCm / 2]
  const rings = levels.map((level) => outerRing(body, worn, level, BELT_GAP_CM))
  const radii = rings.map((ring) => ring.radii as number[])
  const widest = (radii[0] as number[]).map((_, k) =>
    Math.max(...radii.map((each) => each[k] as number)),
  )
  const middle = rings[1] as LoftRing
  return levels.map((level) => ({
    ...middle,
    y: level,
    radii: widest,
    color,
    foldDepth: 0,
  }))
}

/** Точек в сечении пряжки. */
const BUCKLE_POINTS = 16

/** Пряжка спереди: скруглённая металлическая пластина чуть выше и шире полосы. */
function buckleMesh(band: LoftRing, widthCm: number, color: Rgb): MeshData {
  const front = ringPointAt(band, Math.PI / 2, 0.15)
  const halfWidth = widthCm * 0.75 + 0.4
  const halfHeight = widthCm / 2 + 0.45
  const layers = [0, 0.45]
  const rings = layers.map((depth) =>
    Array.from({ length: BUCKLE_POINTS }, (_, k): Vec3 => {
      const [u, v] = superellipse((2 * Math.PI * k) / BUCKLE_POINTS, 5)
      return [front[0] + u * halfWidth, front[1] + v * halfHeight, front[2] + depth]
    }),
  )
  return ringsMesh(rings, color)
}

/** Ремень на высоте y поверх деталей worn. */
export function beltPieces(
  body: BodyModel,
  worn: readonly GarmentPart[],
  y: number,
  belt: SceneAccessory,
): AccessoryPiece[] {
  const kind = beltKindFor(belt.title)
  const look = BELT_LOOK[kind]
  const color = hexToRgb(belt.colorHex)
  // Плетёный ремень — с мелким рельефом плетения по окружности.
  const rings = beltRings(body, worn, y, look.widthCm, color).map((ring) => ({
    ...ring,
    foldDepth: kind === 'braided' ? 0.08 : 0,
  }))
  const band = loftMesh(rings, {
    ...DEFAULT_LOFT,
    stepsPerSpan: 2,
    foldCount: kind === 'braided' ? 96 : 0,
    edgeThickness: kind === 'chain' ? 0.3 : 0.25,
  })
  const pieces: AccessoryPiece[] = [
    { data: band, roughness: look.roughness, metalness: look.metalness },
  ]
  if (kind !== 'chain') {
    const metal = hexToRgb(hardwareHex(belt.colorName))
    pieces.push({
      data: buckleMesh(rings[1] as LoftRing, look.widthCm, metal),
      roughness: 0.3,
      metalness: 1,
    })
  }
  return pieces
}
