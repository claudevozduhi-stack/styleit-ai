// Тесты белья: тело никогда не обнажено, а голова, руки и живот остаются кожей.
import { describe, expect, it } from 'vitest'
import { testHumanModel as model } from '../../tests/humanModelFixture'
import type { Measurements } from '../../types/body'
import { fitHuman } from './humanFit'
import { PART } from './humanModel'
import { NO_UNDERWEAR_CM, underwearDistance } from './underwear'

const female: Measurements = {
  gender: 'female',
  heightCm: 166,
  weightKg: 59,
  chestCm: 90,
  waistCm: 70,
  hipsCm: 97,
}
const male: Measurements = {
  gender: 'male',
  heightCm: 181,
  weightKg: 79,
  chestCm: 100,
  waistCm: 84,
  hipsCm: 98,
}

/**
 * Доля вершин туловища у уровня зоны (±1 см), закрытых бельём; frontOnly — только передняя
 * половина сечения (топ сзади уже, чем спереди).
 */
function coveredShare(
  m: Measurements,
  level: (zone: Record<string, number>) => number,
  frontOnly = false,
): number {
  const fitted = fitHuman(model, m)
  const distance = underwearDistance(model, fitted, m.gender)
  const y = level(fitted.zoneY)
  const ring: number[] = []
  for (let vertex = 0; vertex < model.vertexCount; vertex += 1) {
    if (model.parts[vertex] !== PART.torso) continue
    if (Math.abs((fitted.positions[vertex * 3 + 1] as number) - y) > 1) continue
    ring.push(vertex)
  }
  const depths = ring.map((vertex) => fitted.positions[vertex * 3 + 2] as number)
  const middle = (Math.min(...depths) + Math.max(...depths)) / 2
  const counted = frontOnly
    ? ring.filter((vertex) => (fitted.positions[vertex * 3 + 2] as number) > middle)
    : ring
  return counted.filter((vertex) => (distance[vertex] as number) > 0).length / counted.length
}

describe('бельё', () => {
  for (const person of [female, male]) {
    it(`голова и руки никогда не закрыты (${person.gender})`, () => {
      const fitted = fitHuman(model, person)
      const distance = underwearDistance(model, fitted, person.gender)
      for (let vertex = 0; vertex < model.vertexCount; vertex += 1) {
        const part = model.parts[vertex]
        if (part === PART.head || part === PART.armPositiveX || part === PART.armNegativeX) {
          expect(distance[vertex]).toBe(NO_UNDERWEAR_CM)
        }
      }
    })

    it(`таз закрыт целиком, талия открыта (${person.gender})`, () => {
      expect(coveredShare(person, (zone) => zone.hips as number)).toBe(1)
      expect(coveredShare(person, (zone) => zone.waist as number)).toBe(0)
    })
  }

  it('у женской фигуры грудь спереди закрыта топом, у мужской — нет', () => {
    expect(coveredShare(female, (zone) => zone.chest as number, true)).toBe(1)
    expect(coveredShare(male, (zone) => zone.chest as number, true)).toBe(0)
  })
})
