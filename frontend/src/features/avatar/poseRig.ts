// Скелетные данные позы манекена: доли веса костей MakeHuman у вершин и суставов, выбор
// вершин руки и поворот их с весом (линейный скиннинг). Чистые функции без three.js.
import { PART, jointPosition, type HumanModel } from './humanModel'
import { rotateVertex, type Vec3 } from './poseMath'

/** Номер доли веса в poseWeights (по пять долей на вершину). */
export const POSE_CHANNEL = { forearm: 0, hand: 1, fingers: 2, thumb: 3, head: 4 } as const
const POSE_CHANNELS = 5

export type PoseChannel = (typeof POSE_CHANNEL)[keyof typeof POSE_CHANNEL]

/** Сторона руки: +1 — рука при x > 0 (суставы «l-»), −1 — при x < 0 (суставы «r-»). */
export type Side = 1 | -1

/** Суставы, которые движутся вместе с головой целиком. */
const HEAD_JOINTS = new Set([
  'head',
  'head-2',
  'jaw',
  'l-eye',
  'r-eye',
  'l-eye-target',
  'r-eye-target',
])

/** Имя сустава по номеру вершины (суставы идут в файле после вершин тела). */
function jointName(model: HumanModel, vertex: number): string {
  for (const [name, index] of model.joints) if (index === vertex) return name
  return ''
}

/** Доля веса вершины по каналу позы; у суставов — по их месту в скелете. */
export function poseWeight(model: HumanModel, vertex: number, channel: PoseChannel): number {
  if (vertex < model.vertexCount) {
    return model.poseWeights[vertex * POSE_CHANNELS + channel] as number
  }
  const name = jointName(model, vertex)
  if (channel === POSE_CHANNEL.head) return HEAD_JOINTS.has(name) ? 1 : 0
  // Центр кисти лежит ниже локтя: он движется вместе с предплечьем.
  if (channel === POSE_CHANNEL.forearm) return name.endsWith('-hand') ? 1 : 0
  return 0
}

/** Вершина относится к руке стороны side (тело — по части, сустав — по имени). */
export function onArmSide(model: HumanModel, vertex: number, side: Side): boolean {
  if (vertex < model.vertexCount) {
    return model.parts[vertex] === (side > 0 ? PART.armPositiveX : PART.armNegativeX)
  }
  return jointName(model, vertex).startsWith(side > 0 ? 'l-' : 'r-')
}

/** Суставы руки стороны side. */
export function armJoints(model: HumanModel, positions: Float32Array, side: Side) {
  const prefix = side > 0 ? 'l-' : 'r-'
  return {
    shoulder: jointPosition(model, positions, `${prefix}shoulder`),
    elbow: jointPosition(model, positions, `${prefix}elbow`),
    hand: jointPosition(model, positions, `${prefix}hand`),
  }
}

/** Точка вершины. */
export function pointOf(positions: Float32Array, vertex: number): Vec3 {
  return [
    positions[vertex * 3] as number,
    positions[vertex * 3 + 1] as number,
    positions[vertex * 3 + 2] as number,
  ]
}

/** Точки вершин тела на руке side, выбранные условием pick. */
export function armPoints(
  model: HumanModel,
  positions: Float32Array,
  side: Side,
  pick: (vertex: number) => boolean,
): Vec3[] {
  const points: Vec3[] = []
  for (let vertex = 0; vertex < model.vertexCount; vertex += 1) {
    if (onArmSide(model, vertex, side) && pick(vertex)) points.push(pointOf(positions, vertex))
  }
  if (points.length === 0) throw new RangeError('В модели нет вершин кисти для позы')
  return points
}

/** Средняя точка набора точек. */
export function centroid(points: Vec3[]): Vec3 {
  const sum: Vec3 = [0, 0, 0]
  for (const point of points) for (let axis = 0; axis < 3; axis += 1) sum[axis]! += point[axis]!
  return [sum[0] / points.length, sum[1] / points.length, sum[2] / points.length]
}

/** Поворот вокруг оси через точку. */
export interface Turn {
  pivot: Vec3
  axis: Vec3
  angle: number
}

/** Поворачивает вершины руки side вокруг оси на угол, умноженный на вес вершины. */
export function rotateArm(
  model: HumanModel,
  positions: Float32Array,
  side: Side,
  turn: Turn,
  weightOf: (vertex: number) => number,
): void {
  const total = positions.length / 3
  for (let vertex = 0; vertex < total; vertex += 1) {
    if (!onArmSide(model, vertex, side)) continue
    const weight = weightOf(vertex)
    if (weight === 0) continue
    rotateVertex(positions, vertex, turn.pivot, turn.axis, turn.angle * weight)
  }
}
