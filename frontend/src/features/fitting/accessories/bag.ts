// Сумки: через плечо (корпус у бедра, ремешок наискосок через грудь и спину), в руке
// (тоут или портфель у правой руки с ручками к ладони) и рюкзак (на спине, лямки через
// плечи). Чистые функции без three.js; координаты в сантиметрах.
import type { MeshData, Rgb } from '../../avatar/loft'
import { PART } from '../../avatar/humanModel'
import { sectionAt, type BodyModel, type BodySurface } from '../../avatar/sections'
import { combine, roundedBoxMesh, tubeMesh, type BoxFrame, type Vec3 } from './meshGrid'
import {
  angleOf,
  chainMeshAlong,
  controlBelow,
  linkNodes,
  nearAngle,
  ribbonMesh,
  shoulderArc,
  smoothNodes,
  torsoNodes,
  type StrapControl,
  type StrapNode,
} from './strap'
import type { BagKind } from './kinds'
import type { TorsoProfile } from './torsoProfile'

/** Половины размеров корпуса: ширина, высота, глубина, см. */
export interface BagSize {
  width: number
  height: number
  depth: number
}

/** Размер корпуса по виду и названию: мини меньше, боулинг объёмнее. */
export function bagSizeFor(kind: BagKind, title: string): BagSize {
  if (kind === 'backpack') return { width: 13, height: 18, depth: 6.5 }
  if (kind === 'tote') {
    return /портфел/i.test(title)
      ? { width: 18, height: 13, depth: 4 }
      : { width: 17, height: 16, depth: 5 }
  }
  if (/мини/i.test(title)) return { width: 9, height: 6.5, depth: 3 }
  if (/боулинг/i.test(title)) return { width: 14, height: 9, depth: 6.5 }
  return { width: 11, height: 8, depth: 3.5 }
}

/** Ширина лямки рюкзака, см. */
const BACKPACK_STRAP_CM = 3.5
/** Зазор корпуса от одежды, см. */
const BODY_GAP_CM = 0.6

/** Корпус, касающийся одежды задней стенкой: направление angle на высоте centerY. */
function bodyFrame(profile: TorsoProfile, angle: number, centerY: number, size: BagSize): BoxFrame {
  const out: Vec3 = [Math.cos(angle), 0, Math.sin(angle)]
  // Правая тройка осей: right × up = out.
  const right: Vec3 = [Math.sin(angle), 0, -Math.cos(angle)]
  const reach = Math.max(
    profile.radiusAt(centerY - size.height, angle),
    profile.radiusAt(centerY, angle),
    profile.radiusAt(centerY + size.height, angle),
  )
  const [centerX, centerZ] = profile.centerAt(centerY)
  const radius = reach + BODY_GAP_CM + size.depth
  return {
    center: [centerX + radius * Math.cos(angle), centerY, centerZ + radius * Math.sin(angle)],
    right,
    up: [0, 1, 0],
    out,
  }
}

/** Сетки сумки: корпус и ремешки из материала сумки, цепочки — металл. */
export interface BagMeshes {
  meshes: MeshData[]
  hardware: MeshData[]
}

/** Угол корпуса сумки: across — доля половины ширины (−1..1), lift — от центра вверх, см. */
function boxCorner(frame: BoxFrame, size: BagSize, across: number, lift: number): StrapNode {
  return {
    point: combine([1, frame.center], [across * size.width, frame.right], [lift, frame.up]),
    out: frame.out,
  }
}

/** Конец участка по туловищу у узла пути (его направление и высота). */
function controlAt(profile: TorsoProfile, node: StrapNode, reference: number): StrapControl {
  return [nearAngle(reference, angleOf(profile, node.point)), node.point[1]]
}

/**
 * Сумка через плечо: корпус спереди сбоку у бедра (со стороны x < 0), ремешок наискосок
 * через грудь к другому плечу, по верху плеча и наискосок по спине обратно к сумке.
 */
function crossbodyMeshes(
  body: BodyModel,
  surface: BodySurface,
  profile: TorsoProfile,
  size: BagSize,
  color: Rgb,
  chain: boolean,
  hardware: Rgb,
): BagMeshes {
  const angle = Math.PI / 2 + 0.75
  const top = body.landmarks.hipsY + 4
  const frame = bodyFrame(profile, angle, top - size.height, size)
  // right корпуса смотрит к середине груди: там начинается передний участок ремешка.
  const inner = boxCorner(frame, size, 0.8, size.height - 0.5)
  const outer = boxCorner(frame, size, -0.8, size.height - 0.5)
  const arc = shoulderArc(surface, profile, body.landmarks, 1)
  const arcFront = arc[0]
  const arcBack = arc[arc.length - 1]
  if (!arcFront || !arcBack) throw new RangeError('Не найден верх плеча для ремешка')
  const start = controlAt(profile, inner, angle)
  const front = controlBelow(profile, arcFront, true, 0.8)
  const back = controlBelow(profile, arcBack, false, -0.8)
  const end = controlAt(profile, outer, -Math.PI - 0.6)
  const frontNodes = torsoNodes(profile, [
    start,
    [(start[0] + front[0]) / 2, (start[1] + front[1]) / 2],
    front,
  ])
  const backNodes = torsoNodes(profile, [
    back,
    [-Math.PI / 2, (back[1] + top) / 2],
    [-Math.PI + 0.3, top + 4],
    end,
  ])
  const path = smoothNodes([
    ...linkNodes(inner, frontNodes[0] as StrapNode),
    ...frontNodes,
    ...linkNodes(frontNodes[frontNodes.length - 1] as StrapNode, arcFront, 3),
    ...arc,
    ...linkNodes(arcBack, backNodes[0] as StrapNode, 3),
    ...backNodes,
    ...linkNodes(backNodes[backNodes.length - 1] as StrapNode, outer),
  ])
  const box = roundedBoxMesh(frame, size, color)
  return chain
    ? { meshes: [box], hardware: [chainMeshAlong(path, hardware)] }
    : { meshes: [box, ribbonMesh(path, color)], hardware: [] }
}

/** Лямка рюкзака: от верха корпуса через плечо side вниз по груди до подмышки. */
function backpackStrap(
  body: BodyModel,
  surface: BodySurface,
  profile: TorsoProfile,
  corner: StrapNode,
  side: 1 | -1,
  color: Rgb,
): MeshData {
  const arc = shoulderArc(surface, profile, body.landmarks, side, BACKPACK_STRAP_CM).reverse()
  const arcBack = arc[0]
  const arcFront = arc[arc.length - 1]
  if (!arcFront || !arcBack) throw new RangeError('Не найден верх плеча для лямки')
  const start = controlAt(profile, corner, -Math.PI / 2)
  const back = controlBelow(profile, arcBack, false, start[0])
  const front = controlBelow(profile, arcFront, true, back[0] + side * 0.8)
  const end: StrapControl = [
    nearAngle(front[0], Math.PI / 2 - side * 0.85),
    body.landmarks.armpitY - 4,
  ]
  const backNodes = torsoNodes(profile, [start, back])
  const frontNodes = torsoNodes(profile, [front, end])
  return ribbonMesh(
    smoothNodes([
      ...linkNodes(corner, backNodes[0] as StrapNode),
      ...backNodes,
      ...linkNodes(backNodes[backNodes.length - 1] as StrapNode, arcBack, 3),
      ...arc,
      ...linkNodes(arcFront, frontNodes[0] as StrapNode, 3),
      ...frontNodes,
    ]),
    color,
    BACKPACK_STRAP_CM,
  )
}

/** Рюкзак: корпус на спине, две лямки через плечи до подмышек спереди. */
function backpackMeshes(
  body: BodyModel,
  surface: BodySurface,
  profile: TorsoProfile,
  size: BagSize,
  color: Rgb,
): MeshData[] {
  const { chestY, waistY } = body.landmarks
  const centerY = (chestY + waistY) / 2 + 3
  const frame = bodyFrame(profile, -Math.PI / 2, centerY, size)
  // У рюкзака right корпуса смотрит в сторону x < 0.
  const rightCorner = boxCorner(frame, size, -0.6, size.height - 2)
  const leftCorner = boxCorner(frame, size, 0.6, size.height - 2)
  return [
    roundedBoxMesh(frame, size, color),
    backpackStrap(body, surface, profile, rightCorner, 1, color),
    backpackStrap(body, surface, profile, leftCorner, -1, color),
  ]
}

/** Центр правой ладони: середина сечения руки чуть ниже запястья. */
export function rightHandCenter(body: BodyModel): Vec3 {
  const section = sectionAt(body.parts.rightArm.sections, body.landmarks.wristY - 4)
  return [section.centerX, section.y, section.centerZ ?? 0]
}

/** Наибольшее x правого бедра (тело и брюки) в полосе высот и глубины, см. */
function thighReach(
  surface: BodySurface,
  low: number,
  high: number,
  zMin: number,
  zMax: number,
): number {
  let reach = 0
  const sides = new Set<number>([PART.legPositiveX, PART.torso])
  for (let vertex = 0; vertex < Math.min(surface.count, surface.parts.length); vertex += 1) {
    if (!sides.has(surface.parts[vertex] as number)) continue
    const y = surface.positions[vertex * 3 + 1] as number
    const z = surface.positions[vertex * 3 + 2] as number
    if (y < low || y > high || z < zMin || z > zMax) continue
    reach = Math.max(reach, surface.positions[vertex * 3] as number)
  }
  return reach
}

/** Тоут или портфель в правой руке: корпус вдоль бедра, ручки к ладони. */
function toteMeshes(body: BodyModel, surface: BodySurface, size: BagSize, color: Rgb): MeshData[] {
  const hand = rightHandCenter(body)
  const top = hand[1] - 6
  const centerY = top - size.height
  const reach = thighReach(
    surface,
    centerY - size.height,
    top,
    hand[2] - size.width,
    hand[2] + size.width,
  )
  const centerX = Math.max(hand[0] + 0.5, reach + BODY_GAP_CM + size.depth)
  const frame: BoxFrame = {
    center: [centerX, centerY, hand[2]],
    right: [0, 0, -1],
    up: [0, 1, 0],
    out: [1, 0, 0],
  }
  const handle = (side: number): MeshData => {
    const x = centerX + side * size.depth * 0.55
    const from: Vec3 = [x, top - 0.3, hand[2] + size.width * 0.45]
    const to: Vec3 = [x, top - 0.3, hand[2] - size.width * 0.45]
    const peak: Vec3 = [x * 0.5 + hand[0] * 0.5, hand[1] + 1.5, hand[2]]
    const points = Array.from({ length: 21 }, (_, index) => {
      const t = index / 20
      return combine([(1 - t) ** 2, from], [2 * t * (1 - t), peak], [t * t, to])
    })
    return tubeMesh(points, 0.45, color)
  }
  return [roundedBoxMesh(frame, size, color), handle(-1), handle(1)]
}

/** Сумка выбранного вида. surface — тело с надетым образом, profile — его туловище. */
export function bagMeshes(
  body: BodyModel,
  surface: BodySurface,
  profile: TorsoProfile,
  kind: BagKind,
  title: string,
  color: Rgb,
  hardware: Rgb,
): BagMeshes {
  const size = bagSizeFor(kind, title)
  if (kind === 'backpack')
    return { meshes: backpackMeshes(body, surface, profile, size, color), hardware: [] }
  if (kind === 'tote') return { meshes: toteMeshes(body, surface, size, color), hardware: [] }
  return crossbodyMeshes(body, surface, profile, size, color, /цепоч/i.test(title), hardware)
}
