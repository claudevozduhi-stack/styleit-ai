// Тесты спокойной позы манекена на настоящей модели MakeHuman: локоть, кисть, пальцы, голова.
import { describe, expect, it } from 'vitest'
import { testHumanModel as model } from '../../tests/humanModelFixture'
import type { Measurements } from '../../types/body'
import { fitHuman } from './humanFit'
import { applyMorphs, jointPosition } from './humanModel'
import { RELAXED_POSE, relaxPose, straightenElbow, tiltHead } from './humanPose'
import { angleBetween, subtract, type Vec3 } from './poseMath'
import { POSE_CHANNEL, armPoints, centroid, poseWeight, type Side } from './poseRig'

/** Тело в исходной позе MakeHuman (женская фигура). */
function restBody(): Float32Array {
  return applyMorphs(model, { female: 1 })
}

/** Угол сгиба локтя руки side: между плечом и предплечьем. */
function elbowAngle(positions: Float32Array, side: Side): number {
  const prefix = side > 0 ? 'l-' : 'r-'
  const shoulder = jointPosition(model, positions, `${prefix}shoulder`)
  const elbow = jointPosition(model, positions, `${prefix}elbow`)
  const hand = jointPosition(model, positions, `${prefix}hand`)
  return angleBetween(subtract(elbow, shoulder), subtract(hand, elbow))
}

/** Средняя точка вершин канала с долей больше 0.99 на руке side. */
function channelCenter(positions: Float32Array, side: Side, channel: 0 | 1 | 2 | 3): Vec3 {
  return centroid(
    armPoints(model, positions, side, (vertex) => poseWeight(model, vertex, channel) > 0.99),
  )
}

describe('доли веса позы в файле модели', () => {
  it('у каждой вершины пять долей 0..1, кисть входит в предплечье', () => {
    expect(model.poseWeights.length).toBe(model.vertexCount * 5)
    for (let vertex = 0; vertex < model.vertexCount; vertex += 1) {
      const forearm = poseWeight(model, vertex, POSE_CHANNEL.forearm)
      const hand = poseWeight(model, vertex, POSE_CHANNEL.hand)
      expect(hand).toBeLessThanOrEqual(forearm + 0.01)
    }
  })
})

describe('спокойная поза', () => {
  it('выпрямляет локоть до заданного сгиба', () => {
    const positions = restBody()
    // В исходной позе MakeHuman предплечье заметно согнуто вперёд.
    expect(elbowAngle(positions, 1)).toBeGreaterThan(0.6)
    straightenElbow(model, positions, 1, RELAXED_POSE.elbowBendRad)
    expect(elbowAngle(positions, 1)).toBeCloseTo(RELAXED_POSE.elbowBendRad, 2)
  })

  it('ладонь обращена к бедру, большой палец впереди', () => {
    const positions = restBody()
    relaxPose(model, positions)
    for (const side of [1, -1] as const) {
      const palm = channelCenter(positions, side, POSE_CHANNEL.hand)
      const thumb = channelCenter(positions, side, POSE_CHANNEL.thumb)
      // Большой палец смотрит вперёд (+Z) сильнее, чем в сторону.
      const toThumb = subtract(thumb, palm)
      expect(toThumb[2]).toBeGreaterThan(Math.abs(toThumb[0]))
    }
  })

  it('пальцы сведены: веер у кончиков почти не шире, чем у костяшек', () => {
    const rest = restBody()
    const relaxed = restBody()
    relaxPose(model, relaxed)
    const spread = (positions: Float32Array) => {
      const tips = armPoints(model, positions, 1, (v) => poseWeight(model, v, 2) > 0.99)
      const center = centroid(tips)
      return tips.reduce((sum, point) => sum + Math.hypot(...subtract(point, center)), 0)
    }
    expect(spread(relaxed)).toBeLessThan(spread(rest))
  })

  it('руки двигаются зеркально: кисти на одной высоте', () => {
    const positions = restBody()
    relaxPose(model, positions)
    const left = jointPosition(model, positions, 'l-hand')
    const right = jointPosition(model, positions, 'r-hand')
    expect(left[1]).toBeCloseTo(right[1], 1)
    expect(left[0]).toBeCloseTo(-right[0], 1)
  })

  it('наклон головы опускает подбородок, шея и плечи на месте', () => {
    const positions = restBody()
    const jawBefore = jointPosition(model, positions, 'jaw')
    const shoulderBefore = jointPosition(model, positions, 'l-shoulder')
    tiltHead(model, positions, (10 * Math.PI) / 180)
    expect(jointPosition(model, positions, 'jaw')[1]).toBeLessThan(jawBefore[1])
    expect(jointPosition(model, positions, 'l-shoulder')).toEqual(shoulderBefore)
  })

  it('в позе по умолчанию голова поднята: подбородок не опущен', () => {
    const positions = restBody()
    const jawBefore = jointPosition(model, positions, 'jaw')
    relaxPose(model, positions)
    expect(jointPosition(model, positions, 'jaw')[1]).toBeGreaterThanOrEqual(jawBefore[1] - 0.01)
  })
})

describe('кисти у подогнанного тела', () => {
  const measurements: Measurements = {
    gender: 'male',
    heightCm: 180,
    weightKg: 78,
    chestCm: 100,
    waistCm: 86,
    hipsCm: 98,
  }

  it('кисть висит у бедра, а не вынесена вперёд', () => {
    const { positions } = fitHuman(model, measurements)
    const hand = jointPosition(model, positions, 'l-hand')
    const hip = jointPosition(model, positions, 'l-upper-leg')
    // Запястье не дальше 8 см впереди тазобедренного сустава.
    expect(hand[2] - hip[2]).toBeLessThan(8)
    expect(hand[1]).toBeLessThan(hip[1])
  })
})
