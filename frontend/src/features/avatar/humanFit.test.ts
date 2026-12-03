// Тесты анатомического тела: разбор файла модели MakeHuman и подгонка под мерки.
import { describe, expect, it } from 'vitest'
import { testHumanModel as model } from '../../tests/humanModelFixture'
import type { Measurements } from '../../types/body'
import { chestPeak, fitHuman } from './humanFit'
import { PART, jointPosition } from './humanModel'
import { girthAt, trianglesOf } from './meshSlice'

const female: Measurements = {
  gender: 'female',
  heightCm: 168,
  weightKg: 60,
  chestCm: 92,
  waistCm: 72,
  hipsCm: 98,
}

describe('модель тела MakeHuman', () => {
  it('разбирает вершины, треугольники, части и морфы', () => {
    expect(model.vertexCount).toBe(13380)
    expect(model.indices.length % 3).toBe(0)
    expect(model.parts.length).toBe(model.vertexCount)
    expect(model.targets.has('female')).toBe(true)
    expect(model.joints.has('l-shoulder')).toBe(true)
  })
})

describe('подгонка под мерки', () => {
  for (const m of [
    female,
    {
      ...female,
      gender: 'male',
      heightCm: 182,
      weightKg: 82,
      chestCm: 102,
      waistCm: 88,
      hipsCm: 100,
    },
    { ...female, heightCm: 155, weightKg: 85, chestCm: 112, waistCm: 98, hipsCm: 116 },
  ] satisfies Measurements[]) {
    it(`рост и обхваты совпадают с мерками: ${m.gender} ${m.heightCm}`, () => {
      const fitted = fitHuman(model, m)
      let top = -Infinity
      let bottom = Infinity
      for (let vertex = 0; vertex < model.vertexCount; vertex += 1) {
        top = Math.max(top, fitted.positions[vertex * 3 + 1] as number)
        bottom = Math.min(bottom, fitted.positions[vertex * 3 + 1] as number)
      }
      expect(top - bottom).toBeGreaterThan(m.heightCm * 0.97)
      expect(top).toBeLessThanOrEqual(m.heightCm + 0.5)
      const torso = trianglesOf(fitted.positions, model.indices, model.parts, new Set([PART.torso]))
      const hips = trianglesOf(
        fitted.positions,
        model.indices,
        model.parts,
        new Set([PART.torso, PART.legPositiveX, PART.legNegativeX]),
      )
      expect(girthAt(fitted.positions, torso, fitted.zoneY.chest)).toBeCloseTo(m.chestCm, -0.3)
      expect(girthAt(fitted.positions, torso, fitted.zoneY.waist)).toBeCloseTo(m.waistCm, -0.3)
      expect(girthAt(fitted.positions, hips, fitted.zoneY.hips)).toBeCloseTo(m.hipsCm, -0.3)
    })
  }
})

describe('уровень груди', () => {
  it('берёт верхний выступ, даже если живот ниже выступает сильнее', () => {
    // Профиль сверху вниз: грудь (12), провал под ней (11), живот (13).
    const front: Record<number, number> = { 5: 10, 4: 12, 3: 11, 2: 11.5, 1: 13, 0: 12 }
    expect(chestPeak([0, 1, 2, 3, 4, 5], (y) => front[y] as number)).toBe(4)
  })

  it('без провала берёт самую переднюю точку окна', () => {
    expect(chestPeak([0, 1, 2, 3], (y) => [9, 10, 10.1, 10.2][y] as number)).toBe(3)
    expect(chestPeak([0, 1, 2, 3], (y) => [12, 11.9, 11.8, 10][y] as number)).toBe(0)
  })

  it('у плотной подтянутой фигуры грудь на уровне груди, а не живота', () => {
    const m: Measurements = {
      ...female,
      heightCm: 175,
      weightKg: 80,
      chestCm: 104,
      waistCm: 86,
      hipsCm: 110,
    }
    const fitted = fitHuman(model, m)
    expect(fitted.zoneY.chest / m.heightCm).toBeGreaterThan(0.7)
    expect(fitted.zoneY.waist).toBeLessThan(fitted.zoneY.chest - 0.05 * m.heightCm)
  })
})

describe('поза манекена', () => {
  it('стопы стоят ближе, чем в широкой стойке MakeHuman, но не сходятся', () => {
    const fitted = fitHuman(model, female)
    const ankle = jointPosition(model, fitted.positions, 'l-ankle')
    const hip = jointPosition(model, fitted.positions, 'l-upper-leg')
    expect(ankle[0] - hip[0]).toBeLessThan(3)
    expect(ankle[0]).toBeGreaterThan(5)
  })
})

describe('витринный манекен', () => {
  it('лицо гладкое: в профиле головы нет носа, губ и подбородка-ступеньки', () => {
    const fitted = fitHuman(model, female)
    // Самая выступающая вперёд точка головы у середины лица на каждом сантиметре высоты.
    const front = new Map<number, number>()
    for (let vertex = 0; vertex < model.vertexCount; vertex += 1) {
      if (model.parts[vertex] !== PART.head) continue
      if (Math.abs(fitted.positions[vertex * 3] as number) > 1.5) continue
      const level = Math.round(fitted.positions[vertex * 3 + 1] as number)
      const z = fitted.positions[vertex * 3 + 2] as number
      front.set(level, Math.max(front.get(level) ?? -Infinity, z))
    }
    const levels = [...front.keys()].sort((a, b) => a - b)
    const bottom = levels[0] as number
    const top = levels[levels.length - 1] as number
    // Лицо — от подбородка до лба; кривизна профиля там как у яйца, без резких перепадов.
    const face = levels.filter((y) => y > bottom + 2 && y < bottom + 0.75 * (top - bottom))
    for (const y of face) {
      const bend = (front.get(y + 1) ?? 0) - 2 * (front.get(y) ?? 0) + (front.get(y - 1) ?? 0)
      expect(Math.abs(bend)).toBeLessThan(0.5)
    }
  })
})
