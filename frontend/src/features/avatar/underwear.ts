// Базовое бельё 3D-человека: трусы (у мужской фигуры — боксеры) и у женской фигуры
// топ-бандо. Под одеждой его не видно, но тело никогда не показывается обнажённым.
// Бельё не отдельная сетка, а окраска кожи: для каждой вершины считается расстояние до края
// белья (см, плюс — внутри). Расстояние линейно между вершинами, поэтому шейдер рисует по
// нему чёткий край даже на крупных треугольниках. Чистые функции без three.js.
import type { BodyGender } from '../../types/body'
import type { FittedHuman } from './humanFit'
import { PART, type HumanModel } from './humanModel'

/** Расстояние у вершин, где белья быть не может (голова, руки), см. */
export const NO_UNDERWEAR_CM = -10

/** Пояс трусов: доля пути от уровня бёдер к талии. */
const BRIEFS_TOP_SHARE = 0.45
/** Вырез по ноге у трусов: от промежности (см ниже неё) до бока (см ниже уровня бёдер). */
const BRIEFS_LEG_INNER_CM = 1
const BRIEFS_LEG_OUTER_CM = 4
/** Длина боксеров ниже промежности (см). */
const BOXERS_LEG_CM = 7
/** Топ: низ под грудью и верх над ней (см от уровня груди), верх на спине над низом (см). */
const TOP_BELOW_CHEST_CM = 8
const TOP_ABOVE_CHEST_CM = 6
const TOP_BACK_HEIGHT_CM = 6

/** Уровни тела, по которым строится бельё (см). */
interface UnderwearLevels {
  crotchY: number
  hipsY: number
  waistY: number
  chestY: number
  /** Полуширина таза на уровне бёдер. */
  hipHalf: number
  /** Середина глубины туловища на уровне груди (z): впереди — грудь, сзади — спина. */
  chestMidZ: number
}

/** Плавная ступенька 0..1. */
function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(Math.max((x - edge0) / (edge1 - edge0), 0), 1)
  return t * t * (3 - 2 * t)
}

/** Уровни белья по подогнанному телу. */
function underwearLevels(model: HumanModel, fitted: FittedHuman): UnderwearLevels {
  const { positions } = fitted
  const { chest, waist, hips } = fitted.zoneY
  let crotchY = Infinity
  let hipHalf = 0
  let chestZ = [Infinity, -Infinity]
  for (let vertex = 0; vertex < model.vertexCount; vertex += 1) {
    const part = model.parts[vertex]
    const [x, y, z] = [0, 1, 2].map((axis) => positions[vertex * 3 + axis] as number) as [
      number,
      number,
      number,
    ]
    if (part === PART.torso && Math.abs(x) < 2) crotchY = Math.min(crotchY, y)
    if (part !== PART.torso && part !== PART.legPositiveX && part !== PART.legNegativeX) continue
    if (Math.abs(y - hips) < 1) hipHalf = Math.max(hipHalf, Math.abs(x))
    if (part === PART.torso && Math.abs(y - chest) < 1) {
      chestZ = [Math.min(chestZ[0] as number, z), Math.max(chestZ[1] as number, z)]
    }
  }
  const chestMidZ = ((chestZ[0] as number) + (chestZ[1] as number)) / 2
  return { crotchY, hipsY: hips, waistY: waist, chestY: chest, hipHalf, chestMidZ }
}

/** Расстояние до края трусов или боксеров (см, плюс — внутри). */
function briefsDistance(levels: UnderwearLevels, gender: BodyGender, x: number, y: number) {
  const top = levels.hipsY + BRIEFS_TOP_SHARE * (levels.waistY - levels.hipsY)
  let leg: number
  if (gender === 'male') {
    leg = levels.crotchY - BOXERS_LEG_CM
  } else {
    // Вырез поднимается от промежности к боку: спереди и сзади видна форма классических трусов.
    const outward = Math.min(Math.abs(x) / levels.hipHalf, 1) ** 1.5
    const inner = levels.crotchY - BRIEFS_LEG_INNER_CM
    leg = inner + (levels.hipsY - BRIEFS_LEG_OUTER_CM - inner) * outward
  }
  return Math.min(top - y, y - leg)
}

/** Расстояние до края топа-бандо (см, плюс — внутри). Только у туловища. */
function topDistance(levels: UnderwearLevels, y: number, z: number): number {
  const bottom = levels.chestY - TOP_BELOW_CHEST_CM
  // Спереди топ закрывает грудь, сзади — узкая полоса; переход плавный по бокам.
  const front = smoothstep(-3, 3, z - levels.chestMidZ)
  const top =
    bottom +
    TOP_BACK_HEIGHT_CM +
    front * (TOP_BELOW_CHEST_CM + TOP_ABOVE_CHEST_CM - TOP_BACK_HEIGHT_CM)
  return Math.min(top - y, y - bottom)
}

/**
 * Расстояние до края белья у каждой вершины тела (см, плюс — внутри белья). Голова и руки
 * всегда снаружи; топ — только у женской фигуры.
 */
export function underwearDistance(
  model: HumanModel,
  fitted: FittedHuman,
  gender: BodyGender,
): Float32Array {
  const levels = underwearLevels(model, fitted)
  const result = new Float32Array(model.vertexCount).fill(NO_UNDERWEAR_CM)
  for (let vertex = 0; vertex < model.vertexCount; vertex += 1) {
    const part = model.parts[vertex]
    const onTorso = part === PART.torso
    if (!onTorso && part !== PART.legPositiveX && part !== PART.legNegativeX) continue
    const x = fitted.positions[vertex * 3] as number
    const y = fitted.positions[vertex * 3 + 1] as number
    const z = fitted.positions[vertex * 3 + 2] as number
    let distance = briefsDistance(levels, gender, x, y)
    if (gender === 'female' && onTorso) distance = Math.max(distance, topDistance(levels, y, z))
    result[vertex] = Math.max(distance, NO_UNDERWEAR_CM)
  }
  return result
}
