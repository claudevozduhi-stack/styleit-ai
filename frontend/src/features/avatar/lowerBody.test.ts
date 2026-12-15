// Пропорции низа тела (морфы LOWER_BODY в tools/build_body_model.py): ягодицы не выпирают
// над ногами, верх бедра чуть шире, а обхват бёдер по-прежнему равен мерке.
import { describe, expect, it } from 'vitest'
import { testHumanModel as model } from '../../tests/humanModelFixture'
import type { Measurements } from '../../types/body'
import { fitHuman, type FittedHuman } from './humanFit'
import { PART, jointPosition } from './humanModel'
import { girthAt, slicePoints, trianglesOf } from './meshSlice'

/** Фигура и её пропорции на модели до доводки низа (PR 68): с ними сравнивается новая. */
interface Figure {
  measurements: Measurements
  /** Ширина таза к глубине на уровне бёдер. */
  hipWidthToDepth: number
  /** Обхват бедра одной ноги к обхвату бёдер. */
  thighToHips: number
}

const FIGURES: Figure[] = [
  {
    measurements: {
      gender: 'female',
      heightCm: 168,
      weightKg: 60,
      chestCm: 90,
      waistCm: 70,
      hipsCm: 98,
    },
    hipWidthToDepth: 1.632,
    thighToHips: 0.579,
  },
  {
    measurements: {
      gender: 'male',
      heightCm: 180,
      weightKg: 78,
      chestCm: 100,
      waistCm: 84,
      hipsCm: 100,
    },
    hipWidthToDepth: 1.642,
    thighToHips: 0.586,
  },
]

/**
 * Насколько пропорции могут отойти от прежних: заметно (ягодицы меньше, бёдра шире), но
 * немного — вдвое большие доли морфов (+0,09 и +0,035) оказались слишком сильными.
 */
const HIP_WIDTH_TO_DEPTH_GAIN = { min: 0.015, max: 0.035 }
const THIGH_TO_HIPS_GAIN = { min: 0.005, max: 0.015 }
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
  for (const figure of FIGURES) {
    const m = figure.measurements
    const fitted = fitHuman(model, m)
    const hips = extent(
      fitted,
      [PART.torso, PART.legPositiveX, PART.legNegativeX],
      fitted.zoneY.hips,
    )

    it(`обхват бёдер равен мерке: ${m.gender}`, () => {
      expect(hips.girth).toBeCloseTo(m.hipsCm, 0)
    })

    it(`таз чуть шире, ягодицы чуть меньше: ${m.gender}`, () => {
      const gain = hips.width / hips.depth - figure.hipWidthToDepth
      expect(gain).toBeGreaterThan(HIP_WIDTH_TO_DEPTH_GAIN.min)
      expect(gain).toBeLessThan(HIP_WIDTH_TO_DEPTH_GAIN.max)
    })

    it(`верх бедра чуть шире: ${m.gender}`, () => {
      const knee = jointPosition(model, fitted.positions, 'l-knee')[1]
      const thighY = fitted.zoneY.hips - THIGH_SHARE * (fitted.zoneY.hips - knee)
      const thigh = extent(fitted, [PART.legPositiveX], thighY)
      const gain = thigh.girth / m.hipsCm - figure.thighToHips
      expect(gain).toBeGreaterThan(THIGH_TO_HIPS_GAIN.min)
      expect(gain).toBeLessThan(THIGH_TO_HIPS_GAIN.max)
    })
  }
})
