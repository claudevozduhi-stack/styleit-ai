// Причёска 3D-человека, построенная кодом по голове подогнанного тела: короткая мужская
// стрижка или женское каре до подбородка. Внешних 3D-моделей нет — только вершины
// MakeHuman (CC0), уже загруженные для тела. Чистые функции без three.js.
import type { BodyGender } from '../../types/body'
import { hairCap, type CapStyle } from './hairCap'
import { hairCurtain, type CurtainStyle } from './hairCurtain'
import { headFrame, type HeadFrame, type Vec3 } from './hairFrame'
import { mergePieces, type HairMeshData } from './hairGeometry'
import type { HumanModel } from './humanModel'

export type { HairMeshData } from './hairGeometry'

/**
 * Пряди короткой стрижки расходятся от макушки (чуть позади верха головы) во все
 * стороны: вперёд на лоб, вниз к ушам и затылку.
 */
function crownFlow(frame: HeadFrame, point: Vec3): Vec3 {
  const crownY = frame.center[1] + 0.85 * (frame.topY - frame.center[1])
  const crownZ = frame.center[2] - 3 * frame.scale
  return [point[0] - frame.center[0], point[1] - crownY, point[2] - crownZ]
}

/** Пряди каре идут от прямого пробора вбок и вниз, у затылка — назад и вниз. */
function partingFlow(frame: HeadFrame, point: Vec3): Vec3 {
  return [point[0] - frame.center[0], -3 * frame.scale, -frame.scale]
}

const SHORT_CAP: CapStyle = {
  edgeThicknessCm: 0.35,
  crownThicknessCm: 1.8,
  rampCm: 1.5,
  flow: crownFlow,
}

/** Каре: шапка волос с прямым пробором. */
export const BOB_CAP: CapStyle = {
  edgeThicknessCm: 0.5,
  crownThicknessCm: 2,
  rampCm: 2.5,
  flow: partingFlow,
}

/** Каре: висящие пряди до подбородка, чуть длиннее спереди. */
export const BOB_CURTAIN: CurtainStyle = {
  frontDeg: 58,
  frontDropCm: 10.5,
  backDropCm: 9.5,
  topThicknessCm: 1.4,
  tipThicknessCm: 0.6,
  wrapCm: 4,
  flareCm: 0.25,
  curlCm: 0.9,
}

/**
 * Причёска для тела после fitHuman (positions — вершины с центрами суставов): у мужской
 * фигуры — короткая стрижка, у женской — каре до подбородка.
 */
export function buildHair(
  model: HumanModel,
  positions: Float32Array,
  gender: BodyGender,
): HairMeshData {
  const frame = headFrame(model, positions)
  if (gender === 'male') return hairCap(model, positions, frame, SHORT_CAP)
  const cap = hairCap(model, positions, frame, BOB_CAP)
  return mergePieces([cap, hairCurtain(model, positions, frame, cap, BOB_CURTAIN)])
}
