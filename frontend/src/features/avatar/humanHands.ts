// Расслабленная кисть манекена: ладонь к бедру, пальцы сведены и мягко согнуты, большой
// палец прижат к указательному. В исходной позе MakeHuman ладонь развёрнута вперёд, пальцы
// растопырены веером, а большой палец отведён в сторону. Чистые функции без three.js.
import type { HumanModel } from './humanModel'
import {
  acrossAxis,
  angleBetween,
  cross,
  dot,
  normalize,
  signedAngleAround,
  smoothStep,
  subtract,
  widestAxis,
  type Vec3,
} from './poseMath'
import {
  POSE_CHANNEL,
  armJoints,
  armPoints,
  centroid,
  onArmSide,
  pointOf,
  poseWeight,
  rotateArm,
  type Side,
} from './poseRig'

/** Ладонь смотрит на бедро и чуть назад, как у человека, который стоит спокойно. */
const PALM_BACKWARD_SHARE = 0.15
/** Доля, до которой сводится веер пальцев: кончики почти касаются друг друга. */
const FINGER_SPREAD_KEEP = 0.9
/** Какую долю угла между большим пальцем и остальными убрать. */
const THUMB_CLOSE_SHARE = 0.45

/**
 * Оси кисти руки side: костяшки (середина веера пальцев), кончики, направление пальцев,
 * поперечная ось к большому пальцу и нормаль ладони. Линия костяшек — главная ось вершин
 * у основания пальцев; ладонь смотрит по правилу правой руки (для левой руки — зеркально):
 * у опущенной руки с большим пальцем вперёд ладонь обращена к бедру.
 */
function handFrame(model: HumanModel, positions: Float32Array, side: Side) {
  const fingers = (vertex: number) => poseWeight(model, vertex, POSE_CHANNEL.fingers)
  const base = armPoints(model, positions, side, (v) => fingers(v) > 0.35 && fingers(v) < 0.65)
  const knuckles = centroid(base)
  const tips = centroid(armPoints(model, positions, side, (vertex) => fingers(vertex) > 0.99))
  const thumb = centroid(
    armPoints(model, positions, side, (v) => poseWeight(model, v, POSE_CHANNEL.thumb) > 0.5),
  )
  const direction = normalize(subtract(tips, knuckles))
  const line = normalize(acrossAxis(widestAxis(base), direction))
  const across = dot(line, subtract(thumb, knuckles)) >= 0 ? line : (line.map((v) => -v) as Vec3)
  const normal = normalize(cross(direction, across).map((value) => value * side) as Vec3)
  return { knuckles, tips, direction, across, normal }
}

/**
 * Разворачивает кисть ладонью к бедру: предплечье скручивается вокруг своей оси
 * (как при пронации), от нуля у локтя до полного угла у запястья.
 */
export function turnPalmInward(model: HumanModel, positions: Float32Array, side: Side): void {
  const { elbow, hand } = armJoints(model, positions, side)
  const axis = normalize(subtract(hand, elbow))
  const length = Math.hypot(...subtract(hand, elbow))
  const { normal } = handFrame(model, positions, side)
  const target: Vec3 = [-side, 0, -PALM_BACKWARD_SHARE]
  const angle = signedAngleAround(normal, target, axis)
  rotateArm(model, positions, side, { pivot: elbow, axis, angle }, (vertex) => {
    const share = poseWeight(model, vertex, POSE_CHANNEL.forearm)
    if (share === 0) return 0
    const along = dot(subtract(pointOf(positions, vertex), elbow), axis) / length
    return share * smoothStep(along)
  })
}

/** Средний разброс вершин пальцев поперёк кисти среди вершин с долей пальцев по условию. */
function fingerSpread(
  model: HumanModel,
  positions: Float32Array,
  side: Side,
  frame: { knuckles: Vec3; across: Vec3 },
  pick: (share: number) => boolean,
): number {
  const points = armPoints(model, positions, side, (vertex) =>
    pick(poseWeight(model, vertex, POSE_CHANNEL.fingers)),
  )
  const total = points.reduce(
    (sum, point) => sum + Math.abs(dot(subtract(point, frame.knuckles), frame.across)),
    0,
  )
  return total / points.length
}

/**
 * Сводит растопыренные пальцы: смещение поперёк кисти уменьшается тем сильнее, чем дальше
 * вершина от костяшек, — веер пальцев становится почти параллельным.
 */
export function closeFingers(model: HumanModel, positions: Float32Array, side: Side): void {
  const { knuckles, tips, direction, across } = handFrame(model, positions, side)
  const reach = dot(subtract(tips, knuckles), direction)
  const frame = { knuckles, across }
  const atKnuckles = fingerSpread(model, positions, side, frame, (s) => s > 0.35 && s < 0.65)
  const atTips = fingerSpread(model, positions, side, frame, (s) => s > 0.99)
  if (atTips <= atKnuckles || reach <= 0) return
  // Веер растёт линейно от костяшек: разброс на расстоянии d — atKnuckles·(1 + rate·d).
  const rate = (atTips / (atKnuckles * FINGER_SPREAD_KEEP) - 1) / reach
  for (let vertex = 0; vertex < model.vertexCount; vertex += 1) {
    const share = onArmSide(model, vertex, side)
      ? poseWeight(model, vertex, POSE_CHANNEL.fingers)
      : 0
    if (share === 0) continue
    const offset = subtract(pointOf(positions, vertex), knuckles)
    const distance = Math.max(dot(offset, direction), 0)
    const shift = dot(offset, across) * (1 / (1 + rate * distance) - 1) * share
    for (let axis = 0; axis < 3; axis += 1) {
      positions[vertex * 3 + axis] =
        (positions[vertex * 3 + axis] as number) + across[axis]! * shift
    }
  }
}

/**
 * Мягко сгибает четыре пальца к ладони вокруг линии костяшек. Вес растёт к кончикам,
 * поэтому палец изгибается дугой, а не ломается в одном суставе.
 */
export function curlFingers(
  model: HumanModel,
  positions: Float32Array,
  side: Side,
  curlRad: number,
): void {
  const { knuckles, direction, normal } = handFrame(model, positions, side)
  const axis = normalize(cross(direction, normal))
  rotateArm(model, positions, side, { pivot: knuckles, axis, angle: curlRad }, (vertex) =>
    poseWeight(model, vertex, POSE_CHANNEL.fingers),
  )
}

/** Прижимает отведённый большой палец ближе к указательному (поворот у его основания). */
export function closeThumb(model: HumanModel, positions: Float32Array, side: Side): void {
  const share = (vertex: number) => poseWeight(model, vertex, POSE_CHANNEL.thumb)
  const root = centroid(armPoints(model, positions, side, (v) => share(v) > 0.2 && share(v) < 0.5))
  const tip = centroid(armPoints(model, positions, side, (v) => share(v) > 0.99))
  const { direction } = handFrame(model, positions, side)
  const thumbDirection = subtract(tip, root)
  const axis = normalize(cross(thumbDirection, direction))
  const angle = angleBetween(thumbDirection, direction) * THUMB_CLOSE_SHARE
  rotateArm(model, positions, side, { pivot: root, axis, angle }, share)
}

/** Расслабленная кисть руки side: ладонь к бедру, пальцы сведены и согнуты. */
export function relaxHand(
  model: HumanModel,
  positions: Float32Array,
  side: Side,
  fingerCurlRad: number,
): void {
  turnPalmInward(model, positions, side)
  closeFingers(model, positions, side)
  closeThumb(model, positions, side)
  curlFingers(model, positions, side, fingerCurlRad)
}
