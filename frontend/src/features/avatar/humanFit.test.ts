// Тесты анатомического тела: разбор файла модели MakeHuman и подгонка под мерки.
import { describe, expect, it } from 'vitest'
import { testHumanModel as model } from '../../tests/humanModelFixture'
import type { Measurements } from '../../types/body'
import { DEFAULT_INSEAM_SHARE, chestPeak, fitHuman } from './humanFit'
import { PART, jointPosition } from './humanModel'
import { girthAt, trianglesOf } from './meshSlice'
import { crotchHeight } from './humanProportions'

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

describe('поза', () => {
  it('стопы стоят ближе, чем в широкой стойке MakeHuman, но не сходятся', () => {
    const fitted = fitHuman(model, female)
    const ankle = jointPosition(model, fitted.positions, 'l-ankle')
    const hip = jointPosition(model, fitted.positions, 'l-upper-leg')
    expect(ankle[0] - hip[0]).toBeLessThan(3)
    expect(ankle[0]).toBeGreaterThan(5)
  })
})

describe('живое лицо', () => {
  it('в профиле головы есть нос: кончик носа выступает над переносицей больше чем на 1 см', () => {
    const fitted = fitHuman(model, female)
    // Самая выступающая вперёд точка середины лица на каждом полусантиметре высоты.
    const front = new Map<number, number>()
    for (let vertex = 0; vertex < model.vertexCount; vertex += 1) {
      if (model.parts[vertex] !== PART.head) continue
      if (Math.abs(fitted.positions[vertex * 3] as number) > 0.6) continue
      const level = Math.round((fitted.positions[vertex * 3 + 1] as number) * 2) / 2
      const z = fitted.positions[vertex * 3 + 2] as number
      front.set(level, Math.max(front.get(level) ?? -Infinity, z))
    }
    const [noseLevel, noseZ] = [...front.entries()].reduce((best, entry) =>
      entry[1] > best[1] ? entry : best,
    )
    // Кончик носа — на уровне лица, а не макушки или подбородка (~91 % роста).
    expect(noseLevel / fitted.heightCm).toBeGreaterThan(0.88)
    expect(noseLevel / fitted.heightCm).toBeLessThan(0.94)
    const bridge = front.get(noseLevel + 3) ?? Infinity
    expect(noseZ - bridge).toBeGreaterThan(1)
  })
})

/** Наибольший обхват одной ноги (см) в полосе высот от from до to. */
function legGirth(positions: Float32Array, from: number, to: number): number {
  const leg = trianglesOf(positions, model.indices, model.parts, new Set([PART.legPositiveX]))
  let best = 0
  for (let y = from; y <= to; y += 1) best = Math.max(best, girthAt(positions, leg, y))
  return best
}

describe('стройные пропорции', () => {
  it('без мерки шага нога у женской фигуры не короче доли роста по умолчанию', () => {
    const { positions } = fitHuman(model, female)
    const share = crotchHeight(model, positions) / female.heightCm
    expect(share).toBeGreaterThanOrEqual(DEFAULT_INSEAM_SHARE - 0.005)
  })

  it('мерка шага важнее доли по умолчанию', () => {
    const { positions } = fitHuman(model, { ...female, inseamCm: 74 })
    expect(crotchHeight(model, positions)).toBeCloseTo(74, 0)
  })

  it('икра и середина бедра сухие, как у манекена, при обычных мерках', () => {
    const { positions } = fitHuman(model, female)
    const crotch = crotchHeight(model, positions)
    const knee = jointPosition(model, positions, 'l-knee')[1]
    // Обычные значения для женщины 168 см и 60 кг: икра 33–36 см, середина бедра 44–50 см.
    expect(legGirth(positions, knee - 25, knee - 3)).toBeLessThan(35)
    const middle = (crotch + knee) / 2
    expect(legGirth(positions, middle, middle)).toBeLessThan(46)
  })
})
