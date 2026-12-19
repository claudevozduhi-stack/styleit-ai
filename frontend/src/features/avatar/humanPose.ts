// Спокойная поза манекена: локоть почти прямой, кисть расслаблена, голова поднята прямо.
// В исходной позе MakeHuman предплечья вынесены вперёд, ладони развёрнуты вперёд-вверх,
// а голова слегка запрокинута — так манекен выглядит «протянувшим руки». Повороты —
// линейный скиннинг по долям веса костей скелета MakeHuman (poseWeights в файле модели),
// поэтому сгибы плавные. Чистые функции без three.js.
import { jointPosition, type HumanModel } from './humanModel'
import { relaxHand } from './humanHands'
import { angleBetween, cross, normalize, rotateVertex, subtract, type Vec3 } from './poseMath'
import { POSE_CHANNEL, armJoints, poseWeight, rotateArm, type Side } from './poseRig'

/** Параметры спокойной позы. */
export interface RelaxedPose {
  /** Сколько сгиба локтя оставить (угол между плечом и предплечьем), рад. */
  elbowBendRad: number
  /** Мягкий сгиб пальцев к ладони, рад. */
  fingerCurlRad: number
  /** Насколько опустить подбородок (наклон головы вперёд вокруг основания шеи), рад. */
  headTiltRad: number
}

/**
 * Поза по умолчанию: локоть согнут на ~12°, пальцы на ~30°, голова не опущена — уверенная
 * спортивная осанка, взгляд прямо (в исходной позе MakeHuman голова уже стоит ровно).
 */
export const RELAXED_POSE: RelaxedPose = {
  elbowBendRad: (12 * Math.PI) / 180,
  fingerCurlRad: (30 * Math.PI) / 180,
  headTiltRad: 0,
}

/**
 * Выпрямляет локоть до сгиба bendRad: предплечье поворачивается вокруг локтя в плоскости
 * плеча и предплечья, вершины — на долю веса предплечья.
 */
export function straightenElbow(
  model: HumanModel,
  positions: Float32Array,
  side: Side,
  bendRad: number,
): void {
  const { shoulder, elbow, hand } = armJoints(model, positions, side)
  const upper = subtract(elbow, shoulder)
  const fore = subtract(hand, elbow)
  const angle = angleBetween(upper, fore) - bendRad
  if (angle <= 0) return
  const axis = normalize(cross(fore, upper))
  rotateArm(model, positions, side, { pivot: elbow, axis, angle }, (vertex) =>
    poseWeight(model, vertex, POSE_CHANNEL.forearm),
  )
}

/** Наклоняет голову вперёд вокруг основания шеи; шея гнётся плавно по своим позвонкам. */
export function tiltHead(model: HumanModel, positions: Float32Array, angleRad: number): void {
  const pivot = jointPosition(model, positions, 'neck')
  const axis: Vec3 = [1, 0, 0]
  const total = positions.length / 3
  for (let vertex = 0; vertex < total; vertex += 1) {
    const weight = poseWeight(model, vertex, POSE_CHANNEL.head)
    if (weight > 0) rotateVertex(positions, vertex, pivot, axis, angleRad * weight)
  }
}

/**
 * Спокойная поза из исходной позы MakeHuman: локти, кисти, пальцы и голова. Вызывается до
 * того, как руки опускаются к телу (humanModel.lowerArms).
 */
export function relaxPose(
  model: HumanModel,
  positions: Float32Array,
  pose: RelaxedPose = RELAXED_POSE,
): void {
  for (const side of [1, -1] as const) {
    straightenElbow(model, positions, side, pose.elbowBendRad)
    relaxHand(model, positions, side, pose.fingerCurlRad)
  }
  tiltHead(model, positions, pose.headTiltRad)
}
