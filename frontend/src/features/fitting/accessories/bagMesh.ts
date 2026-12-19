// Сумка на манекене: сумка на плечевом ремне (мини, боулинг, тоут) висит сбоку на бедре,
// ремень идёт через левое плечо; рюкзак — на спине, лямки через оба плеча. Корпус сумки —
// скруглённый короб, ремни ложатся по поверхности одетой фигуры.
// Чистые функции без three.js; координаты в сантиметрах.
import type { MeshData, Rgb } from '../../avatar/loft'
import type { BodyModel } from '../../avatar/sections'
import { hexToRgb } from '../colors'
import type { GarmentPart } from '../garment'
import type { Vec3 } from '../footShape'
import {
  bagKindFor,
  hardwareHex,
  type AccessoryPiece,
  type BagKind,
  type SceneAccessory,
} from './accessoryKinds'
import { addScaled, resamplePath, ringsMesh, smoothPath, strapMesh, superellipse } from './sweep'
import { angleAtX, outerRing, outwardAt, ringPointAt, shoulderTop } from './surface'

/** Размеры корпуса, см, и форма: показатель скругления сечения и сужение к верху. */
interface BagShape {
  width: number
  height: number
  depth: number
  /** 2 — овал, 6 — почти прямоугольник. */
  exponent: number
  /** Ширина верха в долях ширины низа (тоут шире кверху, боулинг сужается). */
  topScale: number
  /** Верх корпуса над линией бёдер, см (у рюкзака — под плечами). */
  topAboveHipsCm: number
}

const BAG_SHAPES: Record<BagKind, BagShape> = {
  mini: { width: 19, height: 12.5, depth: 5.5, exponent: 6, topScale: 0.96, topAboveHipsCm: 5 },
  shoulder: { width: 26, height: 18, depth: 8, exponent: 6, topScale: 0.94, topAboveHipsCm: 6 },
  bowling: { width: 30, height: 19, depth: 14, exponent: 3, topScale: 0.7, topAboveHipsCm: 6 },
  tote: { width: 34, height: 29, depth: 11, exponent: 7, topScale: 1.08, topAboveHipsCm: 9 },
  backpack: { width: 29, height: 40, depth: 13, exponent: 5, topScale: 0.9, topAboveHipsCm: 0 },
}

/** Шероховатость: кожа и искусственная кожа блестят, прорезиненная ткань и вощёная — меньше. */
export function bagRoughness(title: string): number {
  if (/прорезин|вощ[её]н/i.test(title)) return 0.6
  if (/стеган|гранулир|фактурн/i.test(title)) return 0.55
  return 0.4
}

/** Каркас сумки: центр низа, направление наружу (лицевая сторона) и вдоль ширины. */
interface BagFrame {
  bottom: Vec3
  outward: Vec3
  across: Vec3
}

/** Точек в сечении корпуса и колец по высоте. */
const BODY_POINTS = 32
const BODY_RINGS = 9

/** Корпус: кольца-сечения снизу вверх, у низа и верха скруглены. */
function bodyMesh(frame: BagFrame, shape: BagShape, color: Rgb): MeshData {
  const rings = Array.from({ length: BODY_RINGS }, (_, index) => {
    const t = index / (BODY_RINGS - 1)
    // Низ и верх чуть уже: углы корпуса мягкие, как у набитой сумки.
    const soft = 0.88 + 0.12 * Math.sin(Math.PI * Math.min(Math.max(t * 1.6, 0), 1))
    const round = shape.exponent <= 3 ? Math.sqrt(Math.max(Math.sin(Math.PI * t), 0.25)) : 1
    const halfWidth = (shape.width / 2) * (1 + (shape.topScale - 1) * t) * soft * round
    const halfDepth = (shape.depth / 2) * soft * (shape.exponent <= 3 ? round : 1)
    const center = addScaled(frame.bottom, [0, 1, 0], shape.height * t)
    return Array.from({ length: BODY_POINTS }, (_, k): Vec3 => {
      const [u, v] = superellipse((2 * Math.PI * k) / BODY_POINTS, shape.exponent)
      return addScaled(addScaled(center, frame.across, u * halfWidth), frame.outward, v * halfDepth)
    })
  })
  return ringsMesh(rings, color)
}

/** Металлическая застёжка на лицевой стороне у верха. */
function claspMesh(frame: BagFrame, shape: BagShape, color: Rgb): MeshData {
  const center = addScaled(
    addScaled(frame.bottom, [0, 1, 0], shape.height * 0.78),
    frame.outward,
    shape.depth / 2 - 0.1,
  )
  const rings = [0, 0.35].map((depth) =>
    Array.from({ length: 12 }, (_, k): Vec3 => {
      const [u, v] = superellipse((2 * Math.PI * k) / 12, 4)
      return addScaled(
        addScaled(addScaled(center, frame.across, u * 1.6), [0, 1, 0], v * 1.1),
        frame.outward,
        depth,
      )
    }),
  )
  return ringsMesh(rings, color)
}

/** Ремень: путь по поверхности одетой фигуры через плечо. */
function strapPieces(
  points: Vec3[],
  outward: Vec3[],
  halfWidth: number,
  color: Rgb,
  roughness: number,
): AccessoryPiece {
  const path = smoothPath(resamplePath(points, 2.5), 4)
  // Нормаль для промежуточных точек — от ближайшей опорной точки.
  const normals = path.map((point) => {
    let best = 0
    let bestDistance = Infinity
    points.forEach((anchor, index) => {
      const distance = Math.hypot(point[0] - anchor[0], point[1] - anchor[1], point[2] - anchor[2])
      if (distance < bestDistance) {
        bestDistance = distance
        best = index
      }
    })
    return outward[best] as Vec3
  })
  return {
    data: strapMesh(path, normals, { halfWidth, halfThickness: 0.16, exponent: 6 }, color),
    roughness,
    metalness: 0,
  }
}

/** Сторона, на которой висит сумка: левый бок (−X), чуть сзади. */
const SIDE_ANGLE = Math.PI + 0.55

/** Сумка на плечевом ремне: корпус на левом бедре, ремень через левое плечо. */
function shoulderBag(
  body: BodyModel,
  worn: readonly GarmentPart[],
  shape: BagShape,
  color: Rgb,
  roughness: number,
): { pieces: AccessoryPiece[]; frame: BagFrame } {
  const { hipsY, shoulderY, armpitY } = body.landmarks
  const topY = hipsY + shape.topAboveHipsCm
  const centerY = topY - shape.height / 2
  const hipRing = outerRing(body, worn, centerY, 0.6)
  const out = outwardAt(SIDE_ANGLE)
  const across: Vec3 = [-out[2], 0, out[0]]
  const contact = ringPointAt(hipRing, SIDE_ANGLE, shape.depth / 2)
  const frame: BagFrame = {
    bottom: [contact[0], topY - shape.height, contact[2]],
    outward: out,
    across,
  }
  const pieces: AccessoryPiece[] = [
    { data: bodyMesh(frame, shape, color), roughness, metalness: 0 },
  ]
  // Концы ремня — у верхних углов корпуса; ремень сходится на плече.
  const end = (sign: number) =>
    addScaled(
      addScaled(frame.bottom, [0, 1, 0], shape.height - 0.5),
      across,
      sign * shape.width * 0.38,
    )
  const shoulderRing = outerRing(body, worn, shoulderY - 2, 0.6)
  const shoulderX = ringPointAt(shoulderRing, Math.PI)[0] * 0.62
  const leg = (front: 1 | -1) => {
    const points: Vec3[] = []
    const normals: Vec3[] = []
    for (const y of [armpitY, (armpitY + shoulderY) / 2]) {
      const ring = outerRing(body, worn, y, 0.6)
      const angle = angleAtX(ring, shoulderX * (y === armpitY ? 1.25 : 1.05), front)
      points.push(ringPointAt(ring, angle, 0.2))
      normals.push(outwardAt(angle))
    }
    return { points, normals }
  }
  const front = leg(1)
  const back = leg(-1)
  const top = shoulderTop(body, worn, shoulderX, 0.5)
  const points = [end(1), ...front.points, top, ...[...back.points].reverse(), end(-1)]
  const normals = [out, ...front.normals, [0, 1, 0] as Vec3, ...[...back.normals].reverse(), out]
  pieces.push(strapPieces(points, normals, 1.1, color, roughness))
  return { pieces, frame }
}

/** Рюкзак на спине с двумя лямками через плечи. */
function backpack(
  body: BodyModel,
  worn: readonly GarmentPart[],
  shape: BagShape,
  color: Rgb,
  roughness: number,
): AccessoryPiece[] {
  const { shoulderY, armpitY, chestY } = body.landmarks
  const topY = shoulderY - 4
  const middle = outerRing(body, worn, topY - shape.height * 0.4, 0.8)
  const backZ = ringPointAt(middle, -Math.PI / 2)[2]
  const frame: BagFrame = {
    bottom: [middle.centerX, topY - shape.height, backZ - shape.depth / 2],
    outward: [0, 0, -1],
    across: [-1, 0, 0],
  }
  const pieces: AccessoryPiece[] = [
    { data: bodyMesh(frame, shape, color), roughness, metalness: 0 },
  ]
  const shoulderRing = outerRing(body, worn, shoulderY - 2, 0.6)
  for (const side of [1, -1]) {
    const shoulderX = ringPointAt(shoulderRing, side > 0 ? 0 : Math.PI)[0] * 0.55
    const chest = outerRing(body, worn, chestY + 3, 0.6)
    const chestAngle = angleAtX(chest, shoulderX * 1.1, 1)
    const under = outerRing(body, worn, armpitY - 6, 0.6)
    const underAngle = side > 0 ? -0.15 : Math.PI + 0.15
    const back = outerRing(body, worn, shoulderY - 2, 0.6)
    const backAngle = angleAtX(back, shoulderX, -1)
    const points: Vec3[] = [
      [side * 6, topY - 1, backZ - 1],
      ringPointAt(back, backAngle, 0.2),
      shoulderTop(body, worn, shoulderX, 0.5),
      ringPointAt(chest, chestAngle, 0.2),
      ringPointAt(under, underAngle, 0.3),
      [side * shape.width * 0.42, topY - shape.height + 5, backZ - 1],
    ]
    const normals: Vec3[] = [
      [0, 0.3, -1],
      outwardAt(backAngle),
      [0, 1, 0],
      outwardAt(chestAngle),
      outwardAt(underAngle),
      [side, 0, -1],
    ]
    pieces.push(strapPieces(points, normals, 1.9, color, roughness))
  }
  return pieces
}

/** Сумка на манекене поверх деталей worn (с верхней одеждой). */
export function bagPieces(
  body: BodyModel,
  worn: readonly GarmentPart[],
  bag: SceneAccessory,
): AccessoryPiece[] {
  const kind = bagKindFor(bag.title)
  const shape = BAG_SHAPES[kind]
  const color = hexToRgb(bag.colorHex)
  const roughness = bagRoughness(bag.title)
  if (kind === 'backpack') return backpack(body, worn, shape, color, roughness)
  const { pieces, frame } = shoulderBag(body, worn, shape, color, roughness)
  const metal = hexToRgb(hardwareHex(bag.colorName))
  pieces.push({ data: claspMesh(frame, shape, metal), roughness: 0.3, metalness: 1 })
  return pieces
}
