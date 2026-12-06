// Тесты причёски: волосы на голове, лицо открыто, пряди не протыкают тело, форма стрижки.
import { describe, expect, it } from 'vitest'
import { testHumanModel as model } from '../../tests/humanModelFixture'
import type { Measurements } from '../../types/body'
import { BOB_CAP, BOB_CURTAIN, buildHair } from './hair'
import { hairCap } from './hairCap'
import { hairCurtain } from './hairCurtain'
import { headAzimuth, headFrame, hairlineY, type HeadFrame } from './hairFrame'
import type { HairMeshData } from './hairGeometry'
import { fitHuman } from './humanFit'
import { PART } from './humanModel'

const woman: Measurements = {
  gender: 'female',
  heightCm: 165,
  weightKg: 58,
  chestCm: 88,
  waistCm: 68,
  hipsCm: 95,
}
const man: Measurements = {
  gender: 'male',
  heightCm: 184,
  weightKg: 82,
  chestCm: 102,
  waistCm: 86,
  hipsCm: 100,
}

/** Тело и причёска для мерок. */
function dressed(person: Measurements): {
  positions: Float32Array
  frame: HeadFrame
  hair: HairMeshData
} {
  const { positions } = fitHuman(model, person)
  return {
    positions,
    frame: headFrame(model, positions),
    hair: buildHair(model, positions, person.gender),
  }
}

/** Вершины сетки причёски как тройки. */
function hairPoints(hair: HairMeshData): Array<[number, number, number]> {
  return Array.from({ length: hair.positions.length / 3 }, (_, vertex) => [
    hair.positions[vertex * 3] as number,
    hair.positions[vertex * 3 + 1] as number,
    hair.positions[vertex * 3 + 2] as number,
  ])
}

describe('линия роста волос', () => {
  it('на лбу выше глаз, над ухом ниже лба, на затылке ниже уровня глаз', () => {
    const { frame } = dressed(woman)
    const forehead = hairlineY(frame, 0)
    expect(forehead - frame.eyeY).toBeGreaterThan(5)
    expect(hairlineY(frame, Math.PI / 2)).toBeLessThan(forehead)
    expect(hairlineY(frame, Math.PI)).toBeLessThan(frame.eyeY - 7)
    // Симметрия: левая и правая сторона одинаковы.
    expect(hairlineY(frame, 1.2)).toBeCloseTo(hairlineY(frame, -1.2), 6)
  })

  it('центр черепа — между лбом и затылком, на уровне чуть выше глаз', () => {
    const { frame } = dressed(man)
    expect(frame.center[0]).toBe(0)
    expect(frame.center[1]).toBeGreaterThan(frame.eyeY)
    expect(frame.topY - frame.eyeY).toBeGreaterThan(8)
    expect(frame.scale).toBeGreaterThan(0.85)
    expect(frame.scale).toBeLessThan(1.15)
  })
})

describe('причёска', () => {
  for (const person of [woman, man]) {
    it(`сетка цельная и корректная (${person.gender})`, () => {
      const { hair } = dressed(person)
      const count = hair.positions.length / 3
      expect(count).toBeGreaterThan(500)
      expect(hair.normals).toHaveLength(count * 3)
      expect(hair.tangents).toHaveLength(count * 4)
      expect(hair.edge).toHaveLength(count)
      expect(hair.shade).toHaveLength(count)
      expect(hair.indices.length % 3).toBe(0)
      expect(Math.max(...hair.indices)).toBeLessThan(count)
      expect(hair.positions.every(Number.isFinite)).toBe(true)
      for (let vertex = 0; vertex < count; vertex += 1) {
        const normal = hair.normals.subarray(vertex * 3, vertex * 3 + 3)
        const flow = hair.tangents.subarray(vertex * 4, vertex * 4 + 3)
        // Прядь лежит на поверхности: направление единичное и поперёк нормали.
        expect(Math.hypot(...flow)).toBeCloseTo(1, 4)
        const across =
          (normal[0] as number) * (flow[0] as number) +
          (normal[1] as number) * (flow[1] as number) +
          (normal[2] as number) * (flow[2] as number)
        expect(Math.abs(across)).toBeLessThan(1e-4)
      }
    })

    it(`волосы покрывают макушку и не закрывают лицо (${person.gender})`, () => {
      const { hair, frame } = dressed(person)
      const points = hairPoints(hair)
      expect(Math.max(...points.map((point) => point[1]))).toBeGreaterThan(frame.topY)
      for (const point of points) {
        const azimuth = Math.abs(headAzimuth(frame, point[0], point[2]))
        // Перед лицом (±35° от середины) волосы только выше лба.
        if (azimuth < (35 * Math.PI) / 180) {
          expect(point[1] - frame.eyeY).toBeGreaterThan(4 * frame.scale)
        }
      }
    })
  }

  it('пряди каре не заходят внутрь головы, ушей и шеи', () => {
    const { positions, frame } = dressed(woman)
    const cap = hairCap(model, positions, frame, BOB_CAP)
    const curtain = hairCurtain(model, positions, frame, cap, BOB_CURTAIN)
    const body: Array<[number, number, number]> = []
    for (let vertex = 0; vertex < model.vertexCount; vertex += 1) {
      const part = model.parts[vertex]
      const y = positions[vertex * 3 + 1] as number
      if ((part !== PART.head && part !== PART.torso) || y < frame.eyeY - 20) continue
      body.push([positions[vertex * 3] as number, y, positions[vertex * 3 + 2] as number])
    }
    // Внешняя поверхность (полная доля света) ниже глаз стоит от кожи хотя бы на 3 мм.
    hairPoints(curtain).forEach((point, vertex) => {
      if (point[1] > frame.eyeY || (curtain.shade[vertex] as number) < 1) return
      const nearest = Math.min(
        ...body.map((skin) =>
          Math.hypot(skin[0] - point[0], skin[1] - point[1], skin[2] - point[2]),
        ),
      )
      expect(nearest).toBeGreaterThan(0.3)
    })
  })

  it('у женской фигуры — каре до подбородка, у мужской — короткая стрижка', () => {
    const female = dressed(woman)
    const male = dressed(man)
    const lowest = (hair: HairMeshData) => Math.min(...hairPoints(hair).map((point) => point[1]))
    // Каре: кончики на 8–12 см ниже глаз, у подбородка.
    const bobDrop = (female.frame.eyeY - lowest(female.hair)) / female.frame.scale
    expect(bobDrop).toBeGreaterThan(8)
    expect(bobDrop).toBeLessThan(12)
    // Стрижка не ниже линии роста волос на затылке (с запасом на треугольники у края).
    expect(lowest(male.hair)).toBeGreaterThan(hairlineY(male.frame, Math.PI) - 3)
  })
})
