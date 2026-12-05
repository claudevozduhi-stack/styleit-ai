// Формы складок юбки: плиссе, воланы и сборки под поясом. Каждая форма — сдвиг вершины
// наружу (только наружу: ткань не уходит в тело) и доля света в глубине складки.

/** Сдвиг наружу и доля света вершины (воланы, плиссе, сборки). */
export interface Shape {
  push: number
  shade: number
}

/** Плиссе: глубина складки у подола, см, и на какой длине от бёдер она набирается. */
export const PLEAT_DEPTH_CM = 1.4
export const PLEAT_RAMP_CM = 14
/** Насколько темнее внутренний сгиб складки плиссе. */
const PLEAT_SHADE = 0.3
/** Волан: высота яруса, насколько расклёшен его низ, число волн и их глубина, см. */
const FLOUNCE_CM = 12
const FLOUNCE_FLARE_CM = 4
const FLOUNCE_WAVES = 22
const FLOUNCE_WAVE_CM = 1.2
/** Шов волана: ступенька наружу и полоса тени под ней. */
const FLOUNCE_STEP_CM = 0.35
const FLOUNCE_SEAM_SHADE = 0.35
/**
 * Сборки: число складок по окружности, глубина складки, см, и пышность юбки под швом.
 * Складки набираются за GATHER_RAMP_CM под талией и к подолу мельчают до доли
 * 1 − GATHER_FADE: ткань расправляется под своим весом.
 */
const GATHER_FOLDS = 26
const GATHER_DEPTH_CM = 1.1
const GATHER_FULLNESS_CM = 1.4
const GATHER_RAMP_CM = 2.5
const GATHER_FALL_CM = 35
const GATHER_FADE = 0.55
/** Насколько темнее дно складки сборок. */
const GATHER_SHADE = 0.32

/** Плавный рост от 0 (value ≤ 0) к 1 (value ≥ width). */
export function ramp(value: number, width: number): number {
  const t = Math.min(Math.max(value / width, 0), 1)
  return t * t * (3 - 2 * t)
}

/** Плиссе: через столбец — гребень складки наружу, между ними — внутренний сгиб темнее. */
export function pleatShape(column: number, depth: number): Shape {
  const ridge = column % 2 === 0
  return { push: ridge ? depth : 0, shade: ridge ? 1 : 1 - PLEAT_SHADE * (depth / PLEAT_DEPTH_CM) }
}

/**
 * Воланы: ярусы высотой FLOUNCE_CM снизу вверх. Низ яруса расклёшен и идёт мелкими
 * волнами, весь ярус чуть выступает над тканью выше него, у шва сверху — тень.
 */
export function flounceShape(distance: number, angle: number, tiers: number): Shape {
  const tier = Math.floor(distance / FLOUNCE_CM)
  if (tier < 0 || tier >= tiers) return { push: 0, shade: 1 }
  const local = distance - tier * FLOUNCE_CM
  const fall = 1 - local / FLOUNCE_CM
  const wave = 0.5 + 0.5 * Math.sin(FLOUNCE_WAVES * angle + tier * 1.7)
  const push = FLOUNCE_STEP_CM + FLOUNCE_FLARE_CM * fall ** 1.5 + FLOUNCE_WAVE_CM * fall * wave
  const seam = 1 - FLOUNCE_SEAM_SHADE * ramp(local - (FLOUNCE_CM - 1.5), 1.5)
  return { push, shade: seam * (1 - 0.15 * fall * (1 - wave)) }
}

/**
 * Сборки под швом талии на глубине drop см ниже него, angle — угол в плане. Складки
 * неровные: фаза синуса сбита гармониками угла (кратными, чтобы окружность замыкалась) и
 * чуть уходит в сторону с высотой. На шве складок нет, сразу под ним они глубже всего,
 * юбка под швом пышнее.
 */
export function gatherShape(drop: number, angle: number): Shape {
  if (drop <= 0) return { push: 0, shade: 1 }
  const envelope = ramp(drop, GATHER_RAMP_CM) * (1 - GATHER_FADE * ramp(drop, GATHER_FALL_CM))
  const phase =
    GATHER_FOLDS * angle +
    1.1 * Math.sin(3 * angle + 0.7) +
    0.6 * Math.sin(7 * angle + 2.1) +
    0.02 * drop * Math.sin(2 * angle + 0.4)
  const fold = 0.5 + 0.5 * Math.sin(phase)
  return {
    push: GATHER_FULLNESS_CM * ramp(drop, GATHER_RAMP_CM * 3) + GATHER_DEPTH_CM * envelope * fold,
    shade: 1 - GATHER_SHADE * envelope * (1 - fold),
  }
}
