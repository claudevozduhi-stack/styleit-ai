// Тесты плеча верха с рукавами: ткань плеча доходит до верха рук, ниже подмышки крой прежний.
import { describe, expect, it } from 'vitest'
import { testHumanModel as model } from '../../tests/humanModelFixture'
import type { SizeOption } from '../../types/analysis'
import { fitHuman } from '../avatar/humanFit'
import { humanBodyModel } from '../avatar/humanSections'
import { sliceSections, type Section } from '../avatar/sections'
import { buildGarment } from './garment'
import { shoulderYoke } from './shoulderYoke'

const body = humanBodyModel(
  model,
  fitHuman(model, {
    gender: 'female',
    heightCm: 168,
    weightKg: 58,
    chestCm: 88,
    waistCm: 68,
    hipsCm: 94,
  }),
)

/** Самая дальняя точка контура сечения по X в сторону side. */
function reachX(section: Section, side: 1 | -1): number {
  const radii = section.radii ?? []
  return Math.max(
    ...radii.map((radius, k) => {
      const x = radius * Math.cos((2 * Math.PI * k) / radii.length)
      return section.centerX + x * side
    }),
  )
}

const torso = sliceSections(
  body.parts.torso.sections,
  body.landmarks.hipsY,
  body.landmarks.neckBaseY,
)
const yoked = shoulderYoke(body, torso)
const armTop = body.parts.rightArm.sections[body.parts.rightArm.sections.length - 1] as Section
const leftTop = body.parts.leftArm.sections[body.parts.leftArm.sections.length - 1] as Section

describe('плечо верха с рукавами', () => {
  it('ниже подмышки сечения не меняются', () => {
    yoked.forEach((section, index) => {
      if (section.y <= body.landmarks.armpitY) expect(section).toBe(torso[index])
    })
  })

  it('у верха руки плечо доходит до середины руки с обеих сторон', () => {
    const top = yoked.filter(
      (section) => section.y >= armTop.y && section.y <= body.landmarks.neckBaseY - 1,
    )
    expect(top.length).toBeGreaterThan(0)
    for (const section of top) {
      expect(reachX(section, 1)).toBeGreaterThanOrEqual(armTop.centerX)
      expect(reachX(section, -1)).toBeGreaterThanOrEqual(-leftTop.centerX)
    }
  })

  it('плечо расширяется плавно от подмышки вверх и не уже тела', () => {
    const shoulders = yoked.filter(
      (section) => section.y > body.landmarks.armpitY && section.y < armTop.y,
    )
    const reaches = shoulders.map((section) => reachX(section, 1))
    for (let index = 1; index < reaches.length; index += 1)
      expect(reaches[index]!).toBeGreaterThanOrEqual(reaches[index - 1]! - 0.3)
    yoked.forEach((section, index) => {
      const own = torso[index]!.radii ?? []
      section.radii?.forEach((radius, k) => expect(radius).toBeGreaterThanOrEqual(own[k]! - 1e-9))
    })
  })

  it('у верха без рукавов плечо не расширяется', () => {
    const option: SizeOption = {
      size_label: 'M',
      size_order: 0,
      score: 0,
      zones: [
        { zone: 'chest', body_cm: 88, size_min_cm: 90, size_max_cm: 94, excess_cm: 0, fit: 'good' },
      ],
    }
    const tank = buildGarment(body, 'tshirt', option, '#ffffff', 'product', 'Хлопковая майка')
    const tee = buildGarment(body, 'tshirt', option, '#ffffff', 'product', 'Базовая футболка')
    const widest = (parts: typeof tank) =>
      Math.max(
        ...parts[0]!.rings
          .filter((ring) => ring.y > body.landmarks.armpitY)
          .map((ring) => Math.max(...(ring.radii ?? [0]))),
      )
    expect(widest(tee)).toBeGreaterThan(widest(tank))
  })
})
