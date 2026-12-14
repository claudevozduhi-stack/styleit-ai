// Пропорции низа тела (морфы LOWER_BODY в tools/build_body_model.py): ягодицы не выпирают
// над ногами, верх бедра широкий, а обхват бёдер по-прежнему равен мерке.
import { describe, expect, it } from 'vitest'
import { testHumanModel as model } from '../../tests/humanModelFixture'
import type { Measurements } from '../../types/body'
import { fitHuman, type FittedHuman } from './humanFit'
import { PART, jointPosition } from './humanModel'
import { girthAt, slicePoints, trianglesOf } from './meshSlice'

const FIGURES: Measurements[] = [
  { gender: 'female', heightCm: 168, weightKg: 60, chestCm: 90, waistCm: 70, hipsCm: 98 },
  { gender: 'male', heightCm: 180, weightKg: 78, chestCm: 100, waistCm: 84, hipsCm: 100 },
]

/** Ширина таза к глубине на уровне бёдер: до доводки было ~1,63 у обеих фигур. */
const MIN_HIP_WIDTH_TO_DEPTH = 1.68
/** Обхват бедра одной ноги к обхвату бёдер: до доводки было ~0,58 у обеих фигур. */
const MIN_THIGH_TO_HIPS = 0.6
/** Где мерить бедро: доля пути от тазобедренного сустава вниз к колену. */
const THIGH_SHARE = 0.3

/** Ширина (по x) и глубина (по z) горизонтального сечения на высоте y, см. */
function extent(fitted: FittedHuman, parts: number[], y: number) {
  const set = trianglesOf(fitted.positions, model.indices, model.parts, new Set(parts))
  const points = slicePoints(fitted.positions, set, y)
  const xs = points.map((point) => point[0])
  const zs = points.map((point) => point[1])
  return {
    width: Math.max(...xs) - Math.min(...xs),
    depth: Math.max(...zs) - Math.min(...zs),
    girth: girthAt(fitted.positions, set, y),
  }
}

describe('пропорции низа тела', () => {
  for (const m of FIGURES) {
    const fitted = fitHuman(model, m)
    const hips = extent(
      fitted,
      [PART.torso, PART.legPositiveX, PART.legNegativeX],
      fitted.zoneY.hips,
    )

    it(`обхват бёдер равен мерке: ${m.gender}`, () => {
      expect(hips.girth).toBeCloseTo(m.hipsCm, 0)
    })

    it(`таз шире, а ягодицы не выпирают назад: ${m.gender}`, () => {
      expect(hips.width / hips.depth).toBeGreaterThan(MIN_HIP_WIDTH_TO_DEPTH)
    })

    it(`верх бедра широкий: ${m.gender}`, () => {
      const knee = jointPosition(model, fitted.positions, 'l-knee')[1]
      const thighY = fitted.zoneY.hips - THIGH_SHARE * (fitted.zoneY.hips - knee)
      const thigh = extent(fitted, [PART.legPositiveX], thighY)
      expect(thigh.girth / m.hipsCm).toBeGreaterThan(MIN_THIGH_TO_HIPS)
    })
  }
})
