// Тесты витринной стойки: основание под стопами, штанга за ногой и в икре.
import { describe, expect, it } from 'vitest'
import { testHumanModel as model } from '../../tests/humanModelFixture'
import { fitHuman } from '../avatar/humanFit'
import { humanMeshData } from '../avatar/humanMesh'
import { buildBodyModel } from '../avatar/sections'
import type { Measurements } from '../../types/body'
import { STAND_BASE_THICKNESS_CM, baseProfile, standLayout } from './mannequinStand'
import { bodyMeshes } from './scene'

const female: Measurements = {
  gender: 'female',
  heightCm: 168,
  weightKg: 60,
  chestCm: 90,
  waistCm: 70,
  hipsCm: 96,
}

const human = humanMeshData(model, fitHuman(model, female).positions, [1, 1, 1])

describe('стойка манекена', () => {
  it('основание вмещает стопы и низ штанги', () => {
    const layout = standLayout([human], female.heightCm)
    for (let index = 0; index < human.positions.length; index += 3) {
      if ((human.positions[index + 1] as number) > 3) continue
      const reach = Math.hypot(
        (human.positions[index] as number) - layout.baseCenter[0],
        (human.positions[index + 2] as number) - layout.baseCenter[2],
      )
      expect(reach).toBeLessThan(layout.baseRadius)
    }
    const rodReach = Math.hypot(
      layout.rodBottom[0] - layout.baseCenter[0],
      layout.rodBottom[2] - layout.baseCenter[2],
    )
    expect(rodReach).toBeLessThan(layout.baseRadius)
    expect(layout.rodBottom[1]).toBe(STAND_BASE_THICKNESS_CM)
  })

  it('штанга стоит за правой ногой и входит в икру спереди назад', () => {
    const layout = standLayout([human], female.heightCm)
    expect(layout.rodEnd[0]).toBeLessThan(0)
    expect(layout.rodElbow[2]).toBeLessThan(layout.rodEnd[2])
    expect(layout.rodElbow[1]).toBeCloseTo(layout.rodEnd[1], 6)
    // Высота крепления — икра: заметно выше щиколотки и ниже колена.
    expect(layout.rodEnd[1]).toBeGreaterThan(20)
    expect(layout.rodEnd[1]).toBeLessThan(45)
  })

  it('подходит и процедурному манекену', () => {
    const body = buildBodyModel(female)
    const layout = standLayout(bodyMeshes(body), body.heightCm)
    expect(layout.baseRadius).toBeGreaterThanOrEqual(20)
    expect(layout.rodEnd[0]).toBeLessThan(0)
  })

  it('без стоп в сетке — ошибка, а не стойка в пустоте', () => {
    expect(() => standLayout([], 168)).toThrow(RangeError)
  })

  it('профиль основания замкнут по оси и имеет заданную толщину', () => {
    const profile = baseProfile(25)
    expect(profile[0]).toEqual([0, 0])
    expect(profile[profile.length - 1]).toEqual([0, STAND_BASE_THICKNESS_CM])
    expect(Math.max(...profile.map(([radius]) => radius))).toBe(25)
  })
})
