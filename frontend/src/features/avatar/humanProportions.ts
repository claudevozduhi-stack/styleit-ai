// Пропорции анатомического тела по необязательным меркам: длина ноги по шву и ширина плеч.
// Чистые функции без three.js; вершины меняются на месте, рост тела сохраняется.
import { PART, jointPosition, type HumanModel } from './humanModel'

/**
 * Ширина плеч (от плечевой точки до плечевой) больше расстояния между центрами плечевых
 * суставов MakeHuman примерно на столько сантиметров: плечевая точка лежит снаружи сустава.
 * С этим запасом тело по умолчанию совпадает с долей роста, принятой у процедурного манекена.
 */
export const SHOULDER_JOINT_ALLOWANCE_CM = 3
/** Насколько можно раздвинуть или сблизить каждое плечо, см: дальше рука отрывается от тела. */
const SHOULDER_SHIFT_LIMIT_CM = 6
/** Полоса над подмышкой (доли от уровня сустава вниз), где туловище плавно следует за плечом. */
const SHOULDER_BAND_CM = { full: 2, none: 9 } as const
/** Допустимая длина ноги по шву — доля роста (как у процедурного манекена). */
const INSEAM_SHARE = { min: 0.4, max: 0.49 } as const
/** Полуширина полосы у середины тела, в которой ищется промежность, см. */
const CROTCH_SEARCH_HALF_WIDTH_CM = 3

/** Суставы, которые сдвигаются вместе с плечом целиком. */
const SHOULDER_JOINTS = ['shoulder', 'elbow', 'hand'] as const

/** Плавный переход 0 → 1 между from и to (кубический). */
function smoothStep(value: number, from: number, to: number): number {
  const share = Math.min(Math.max((value - from) / (to - from), 0), 1)
  return share * share * (3 - 2 * share)
}

/** Высота промежности: самая низкая точка туловища у середины тела. */
export function crotchHeight(model: HumanModel, positions: Float32Array): number {
  let lowest = Infinity
  for (let vertex = 0; vertex < model.vertexCount; vertex += 1) {
    if (model.parts[vertex] !== PART.torso) continue
    if (Math.abs(positions[vertex * 3] as number) > CROTCH_SEARCH_HALF_WIDTH_CM) continue
    lowest = Math.min(lowest, positions[vertex * 3 + 1] as number)
  }
  if (!Number.isFinite(lowest)) throw new RangeError('У тела не найдена промежность')
  return lowest
}

/**
 * Длина ноги по шву: всё ниже промежности растягивается по высоте, всё выше — сжимается
 * (или наоборот), так что рост остаётся прежним. Длина ограничена разумной долей роста.
 */
export function fitInseam(
  model: HumanModel,
  positions: Float32Array,
  inseamCm: number,
  heightCm: number,
): void {
  const target = Math.min(
    Math.max(inseamCm, INSEAM_SHARE.min * heightCm),
    INSEAM_SHARE.max * heightCm,
  )
  const crotch = crotchHeight(model, positions)
  const below = target / crotch
  const above = (heightCm - target) / (heightCm - crotch)
  for (let index = 1; index < positions.length; index += 3) {
    const y = positions[index] as number
    positions[index] = y <= crotch ? y * below : target + (y - crotch) * above
  }
}

/** Ширина плеч тела: расстояние между плечевыми суставами плюс запас до плечевой точки. */
export function shoulderWidth(model: HumanModel, positions: Float32Array): number {
  const left = jointPosition(model, positions, 'l-shoulder')
  const right = jointPosition(model, positions, 'r-shoulder')
  return Math.abs(left[0] - right[0]) + SHOULDER_JOINT_ALLOWANCE_CM
}

/** Доля сдвига плеча для вершины тела: руки целиком, туловище — плавно у плечевого сустава. */
function shoulderShare(
  model: HumanModel,
  positions: Float32Array,
  vertex: number,
  joint: [number, number, number],
): number {
  const part = model.parts[vertex]
  if (part === PART.armPositiveX || part === PART.armNegativeX) return 1
  if (part !== PART.torso) return 0
  const x = Math.abs(positions[vertex * 3] as number)
  const y = positions[vertex * 3 + 1] as number
  // По ширине: от основания шеи (половина расстояния до сустава) до самого сустава.
  const across = smoothStep(x, Math.abs(joint[0]) * 0.5, Math.abs(joint[0]))
  // По высоте: над подмышкой туловище следует за плечом, ниже — не меняется.
  const down = joint[1] - y
  const along = 1 - smoothStep(down, SHOULDER_BAND_CM.full, SHOULDER_BAND_CM.none)
  return Math.max(model.armWeights[vertex] as number, across * along)
}

/**
 * Ширина плеч: руки и плечевой пояс сдвигаются наружу или к середине. Грудь, талия и
 * бёдра не меняются: туловище следует за плечом только выше подмышки.
 */
export function fitShoulders(
  model: HumanModel,
  positions: Float32Array,
  shouldersCm: number,
): void {
  const shift = (shouldersCm - shoulderWidth(model, positions)) / 2
  const half = Math.min(Math.max(shift, -SHOULDER_SHIFT_LIMIT_CM), SHOULDER_SHIFT_LIMIT_CM)
  const joint = jointPosition(model, positions, 'l-shoulder')
  for (let vertex = 0; vertex < model.vertexCount; vertex += 1) {
    const share = shoulderShare(model, positions, vertex, joint)
    if (share === 0) continue
    const x = positions[vertex * 3] as number
    positions[vertex * 3] = x + Math.sign(x) * half * share
  }
  for (const side of ['l', 'r'] as const) {
    for (const name of SHOULDER_JOINTS) {
      const index = model.joints.get(`${side}-${name}`)
      if (index === undefined) throw new RangeError(`В модели нет сустава ${side}-${name}`)
      const x = positions[index * 3] as number
      positions[index * 3] = x + Math.sign(x) * half
    }
  }
}
