// Гладкая шея манекена: у тела MakeHuman на шее заметны жилы (грудино-ключично-сосцевидные
// мышцы) и складки кожи — у манекена шея ровная. Сглаживание Таубина (шаг λ к среднему
// соседей, затем шаг μ обратно) убирает мелкий рельеф и не сжимает шею, в отличие от
// обычного сглаживания Лапласа. Чистые функции без three.js.
import { jointPosition, type HumanModel } from './humanModel'
import { vertexNeighbours } from './modestySmoothing'

/** Шаги сглаживания Таубина: λ > 0 сглаживает, μ < −λ возвращает объём. */
const TAUBIN_LAMBDA = 0.5
const TAUBIN_MU = -0.53
/** Сколько пар шагов λ/μ. */
const TAUBIN_ROUNDS = 100
/**
 * Полоса шеи по высоте, см: от NECK_BELOW_CM ниже основания шеи (сустав neck) до
 * подбородка (сустав jaw), с плавным переходом FADE_CM; в стороны — до NECK_HALF_CM от
 * середины тела, дальше плечи не трогаются.
 */
const NECK_BELOW_CM = 3
const NECK_HALF_CM = 6
const FADE_CM = 2

/** Плавная ступенька 0..1 между edge0 и edge1. */
function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.min(Math.max((value - edge0) / (edge1 - edge0), 0), 1)
  return t * t * (3 - 2 * t)
}

/** Уровни шеи подогнанного тела: основание шеи и подбородок, см. */
export interface NeckBand {
  baseY: number
  chinY: number
}

/** Основание шеи и подбородок по суставам MakeHuman. */
export function neckBand(model: HumanModel, positions: Float32Array): NeckBand {
  return {
    baseY: jointPosition(model, positions, 'neck')[1],
    chinY: jointPosition(model, positions, 'jaw')[1],
  }
}

/** Вес сглаживания точки (x, y): 1 на шее, плавно 0 к плечам, ключицам и подбородку. */
export function neckWeight(band: NeckBand, x: number, y: number): number {
  const above = smoothstep(band.baseY - NECK_BELOW_CM - FADE_CM, band.baseY - NECK_BELOW_CM, y)
  const below = 1 - smoothstep(band.chinY - 2 * FADE_CM, band.chinY - FADE_CM, y)
  const middle = 1 - smoothstep(NECK_HALF_CM, NECK_HALF_CM + FADE_CM, Math.abs(x))
  return above * below * middle
}

/** Один шаг к среднему соседей с коэффициентом factor для вершин active (на месте). */
function relaxStep(
  positions: Float32Array,
  active: number[],
  weights: Float32Array,
  neighbours: number[][],
  factor: number,
): void {
  const next = new Float32Array(active.length * 3)
  active.forEach((vertex, slot) => {
    const around = neighbours[vertex] ?? []
    const step = factor * (weights[vertex] as number)
    for (let axis = 0; axis < 3; axis += 1) {
      const own = positions[vertex * 3 + axis] as number
      let sum = 0
      for (const other of around) sum += positions[other * 3 + axis] as number
      const average = around.length > 0 ? sum / around.length : own
      next[slot * 3 + axis] = own + step * (average - own)
    }
  })
  // Новые координаты записываются после шага, чтобы порядок вершин не влиял на итог.
  active.forEach((vertex, slot) => positions.set(next.subarray(slot * 3, slot * 3 + 3), vertex * 3))
}

/** Сглаживает шею подогнанного тела на месте (вершины после fitHuman, см). */
export function smoothNeck(model: HumanModel, positions: Float32Array): void {
  const band = neckBand(model, positions)
  const weights = new Float32Array(model.vertexCount)
  const active: number[] = []
  for (let vertex = 0; vertex < model.vertexCount; vertex += 1) {
    const x = positions[vertex * 3] as number
    const weight = neckWeight(band, x, positions[vertex * 3 + 1] as number)
    weights[vertex] = weight
    if (weight > 0) active.push(vertex)
  }
  if (active.length === 0) return
  const neighbours = vertexNeighbours(model.indices, model.vertexCount)
  for (let round = 0; round < TAUBIN_ROUNDS; round += 1) {
    relaxStep(positions, active, weights, neighbours, TAUBIN_LAMBDA)
    relaxStep(positions, active, weights, neighbours, TAUBIN_MU)
  }
}
