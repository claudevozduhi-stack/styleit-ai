// Шейный платок: мягкая полоса вокруг шеи поверх воротника вещи, узел спереди сбоку и два
// сужающихся конца, которые лежат на груди. Платок тонкий и шёлковистый, поэтому складки
// мягкие и неглубокие.
// Чистые функции без three.js; координаты в сантиметрах.
import { DEFAULT_LOFT, loftMesh, type LoftRing, type MeshData, type Rgb } from '../../avatar/loft'
import type { BodyModel } from '../../avatar/sections'
import { hexToRgb } from '../colors'
import type { GarmentPart } from '../garment'
import type { Vec3 } from '../footShape'
import type { AccessoryPiece, SceneAccessory } from './accessoryKinds'
import { ringsMesh, smoothPath, strapMesh } from './sweep'
import { outerRing, outwardAt, ringPointAt } from './surface'

/** Шелковистая ткань платка: заметный мягкий блик. */
const SCARF_ROUGHNESS = 0.55
/** Узел — спереди, чуть сбоку от середины (угол от +X к +Z, рад). */
const KNOT_ANGLE = Math.PI / 2 - 0.4

/** Полоса вокруг шеи: от основания шеи вверх, низ чуть шире — ложится на плечи. */
function neckRings(body: BodyModel, worn: readonly GarmentPart[], color: Rgb): LoftRing[] {
  const neck = body.landmarks.neckBaseY
  const levels: Array<[number, number]> = [
    [neck - 1.5, 1.4],
    [neck + 0.8, 0.8],
    [neck + 2.6, 0.6],
    [neck + 4.2, 0.6],
  ]
  return levels.map(([y, gap]) => ({
    ...outerRing(body, worn, y, gap),
    color,
    foldDepth: 0.45,
  }))
}

/** Точек в кольце узла и колец по высоте. */
const KNOT_POINTS = 16
const KNOT_RINGS = 9

/** Узел: сплюснутый эллипсоид, прижатый к полосе спереди. */
function knotMesh(band: LoftRing, color: Rgb): MeshData {
  const center = ringPointAt(band, KNOT_ANGLE, 1.3)
  const out = outwardAt(KNOT_ANGLE)
  const rings = Array.from({ length: KNOT_RINGS }, (_, index) => {
    const t = (index / (KNOT_RINGS - 1)) * Math.PI
    const y = center[1] - 1.8 * Math.cos(t)
    const scale = Math.max(Math.sin(t), 0.05)
    return Array.from({ length: KNOT_POINTS }, (_, k): Vec3 => {
      const angle = (2 * Math.PI * k) / KNOT_POINTS
      // Полуоси: поперёк груди 2.4 см, от груди наружу 1 см.
      const across = 2.4 * scale * Math.cos(angle)
      const depth = 1.0 * scale * Math.sin(angle)
      return [
        center[0] - out[2] * across + out[0] * depth,
        y,
        center[2] + out[0] * across + out[2] * depth,
      ]
    })
  })
  return ringsMesh(rings, color)
}

/** Конец платка: сужающаяся полоса от узла вниз по груди. */
function tailMesh(
  body: BodyModel,
  worn: readonly GarmentPart[],
  startY: number,
  lengthCm: number,
  angleShift: number,
  color: Rgb,
): MeshData {
  const steps = 6
  const path: Vec3[] = []
  const outward: Vec3[] = []
  for (let step = 0; step <= steps; step += 1) {
    const share = step / steps
    const y = startY - share * lengthCm
    const angle = KNOT_ANGLE + angleShift * share
    const ring = outerRing(body, worn, y, 0.9)
    path.push(ringPointAt(ring, angle, 0))
    outward.push(outwardAt(angle))
  }
  return strapMesh(
    smoothPath(path, 2),
    outward,
    { halfWidth: 2.2, halfThickness: 0.12, exponent: 4 },
    color,
    (share) => 1 - 0.75 * share,
  )
}

/** Платок вокруг шеи поверх деталей worn. */
export function scarfPieces(
  body: BodyModel,
  worn: readonly GarmentPart[],
  scarf: SceneAccessory,
): AccessoryPiece[] {
  const color = hexToRgb(scarf.colorHex)
  const rings = neckRings(body, worn, color)
  const band = loftMesh(rings, { ...DEFAULT_LOFT, foldCount: 9, edgeThickness: 0.15 })
  const knotY = (rings[1] as LoftRing).y
  const piece = (data: MeshData): AccessoryPiece => ({
    data,
    roughness: SCARF_ROUGHNESS,
    metalness: 0,
  })
  return [
    piece(band),
    piece(knotMesh(rings[1] as LoftRing, color)),
    piece(tailMesh(body, worn, knotY - 1.5, 11, -0.12, color)),
    piece(tailMesh(body, worn, knotY - 1.8, 8.5, 0.18, color)),
  ]
}
