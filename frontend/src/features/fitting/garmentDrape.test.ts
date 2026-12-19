// Тесты того, как ткань висит на теле: по отвесу ниже груди и с плеча на рукаве.
import { describe, expect, it } from 'vitest'
import { testHumanModel as model } from '../../tests/humanModelFixture'
import type { SizeOption } from '../../types/analysis'
import { fitHuman } from '../avatar/humanFit'
import { humanBodyModel } from '../avatar/humanSections'
import { outlineRadii } from '../avatar/profile'
import type { Section } from '../avatar/sections'
import { FABRIC_DRAPE } from './drape'
import { SLEEVE_DRAPE_SLOPE, buildGarment, drapeSlope, hangSleeve } from './garment'

const body = humanBodyModel(
  model,
  fitHuman(model, {
    gender: 'male',
    heightCm: 180,
    weightKg: 78,
    chestCm: 100,
    waistCm: 86,
    hipsCm: 98,
  }),
)

const zone = (name: 'chest' | 'waist' | 'hips', bodyCm: number) => ({
  zone: name,
  body_cm: bodyCm,
  size_min_cm: bodyCm + 2,
  size_max_cm: bodyCm + 8,
  excess_cm: 0,
  fit: 'good' as const,
})
const option: SizeOption = {
  size_label: 'M',
  size_order: 0,
  score: 0,
  zones: [zone('chest', 100), zone('waist', 86), zone('hips', 98)],
}

/** Самая передняя точка кольца (наибольшее z) — по контуру. */
function frontZ(ring: { centerZ: number } & Parameters<typeof outlineRadii>[0]): number {
  const radii = outlineRadii(ring, 48)
  return Math.max(
    ...radii.map((radius, k) => ring.centerZ + radius * Math.sin((2 * Math.PI * k) / 48)),
  )
}

describe('ткань ниже груди', () => {
  it('жёсткая ткань сходит к телу положе мягкой, свободная вещь — положе облегающей', () => {
    expect(drapeSlope(FABRIC_DRAPE.leather, 0)).toBeLessThan(drapeSlope(FABRIC_DRAPE.knit, 0))
    expect(drapeSlope(FABRIC_DRAPE.knit, 1)).toBeLessThan(drapeSlope(FABRIC_DRAPE.knit, 0))
  })

  it('кожаная куртка спереди не заходит во впадину талии', () => {
    const torso = buildGarment(body, 'jacket', option, '#7a4a2a', 'product', 'Кожаная куртка').find(
      (part) => part.kind === 'torso',
    )!
    const { chestY, waistY } = body.landmarks
    const near = (y: number) =>
      torso.rings.reduce((best, ring) =>
        Math.abs(ring.y - y) < Math.abs(best.y - y) ? ring : best,
      )
    // Перед на талии отступает от переда на груди не больше чем на 3 см.
    expect(frontZ(near(chestY)) - frontZ(near(waistY))).toBeLessThan(3)
  })
})

describe('рукав', () => {
  it('сверху вниз сужается не круче наклона ткани и не уже руки', () => {
    const sections: Section[] = [
      { y: 50, girth: 2 * Math.PI * 4, depthRatio: 1, centerX: 0, radii: Array(48).fill(4) },
      { y: 60, girth: 2 * Math.PI * 4, depthRatio: 1, centerX: 0, radii: Array(48).fill(4) },
      { y: 70, girth: 2 * Math.PI * 8, depthRatio: 1, centerX: 0, radii: Array(48).fill(8) },
    ]
    const hung = hangSleeve(sections)
    // На каждые 10 см ниже «дельты» рукав сужается не больше чем на 10·наклон см ...
    const first = 8 - 10 * SLEEVE_DRAPE_SLOPE
    expect(hung[1]!.radii![0]).toBeCloseTo(first, 5)
    // ... и ниже продолжает свисать, а не облегает руку.
    expect(hung[0]!.radii![0]).toBeCloseTo(Math.max(4, first - 10 * SLEEVE_DRAPE_SLOPE), 5)
    expect(hung[2]!.radii![0]).toBe(8)
    // Обхват растёт вместе с контуром.
    expect(hung[1]!.girth).toBeGreaterThanOrEqual(sections[1]!.girth)
    // Плотный рукав куртки (меньший наклон) висит прямее рубашечного.
    expect(hangSleeve(sections, 0.05)[0]!.radii![0]).toBeGreaterThan(hung[0]!.radii![0]!)
    // Крутой наклон возвращает рукав на руку: не уже её.
    expect(hangSleeve(sections, 1)[0]!.radii![0]).toBeCloseTo(4, 5)
  })
})
