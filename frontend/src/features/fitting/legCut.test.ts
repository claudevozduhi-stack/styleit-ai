// Тесты кроя штанины: вид по названию, обхват по крою, расширение сечения только наружу,
// внутренняя сторона не заходит за середину тела, запас на бёдрах не меняется.
import { describe, expect, it } from 'vitest'
import { testHumanModel as model } from '../../tests/humanModelFixture'
import type { SizeOption } from '../../types/analysis'
import { fitHuman } from '../avatar/humanFit'
import { humanBodyModel } from '../avatar/humanSections'
import type { LoftRing } from '../avatar/loft'
import { outlineRadii } from '../avatar/profile'
import type { Section } from '../avatar/sections'
import { buildGarment } from './garment'
import { cutGirthAt, legCutFor, widenLegSection } from './legCut'
import { JOIN_ABOVE_CM, coverTorsoEdge, extendLegTop, joinWeight } from './legJoin'
import { garmentMeshes } from './scene'

const reference = { thighY: 75, thighGirth: 56, kneeY: 48, ankleY: 8 }

describe('крой по названию', () => {
  it('узнаёт широкие, зауженные к манжете, облегающие и прямые брюки', () => {
    expect(legCutFor('jeans', 'Широкие джинсы свободного кроя')).toBe('wide')
    expect(legCutFor('trousers', 'Широкие спортивные брюки на резинке')).toBe('wide')
    expect(legCutFor('trousers', 'Спортивные брюки с манжетами и серыми вставками')).toBe('tapered')
    expect(legCutFor('jeans', 'Джинсы скинни')).toBe('skinny')
    expect(legCutFor('trousers', 'Хлопковые брюки-чинос')).toBe('straight')
    expect(legCutFor('skirt', 'Широкая юбка')).toBe('skinny')
  })
})

describe('обхват по крою', () => {
  it('выше бедра ограничения нет; узкие не повторяют икру, а идут ровным конусом', () => {
    expect(cutGirthAt('straight', reference, 80)).toBe(0)
    expect(cutGirthAt('skinny', reference, 80)).toBe(0)
    // Узкие уже прямых, но у щиколотки остаётся почти половина обхвата бедра.
    expect(cutGirthAt('skinny', reference, 8)).toBeCloseTo(0.48 * 56, 6)
    expect(cutGirthAt('skinny', reference, 30)).toBeLessThan(cutGirthAt('straight', reference, 30))
  })

  it('широкие шире прямых у колена и внизу, прямые не уже 70 % бедра', () => {
    for (const y of [48, 20, 8]) {
      expect(cutGirthAt('wide', reference, y)).toBeGreaterThan(cutGirthAt('straight', reference, y))
    }
    expect(cutGirthAt('straight', reference, 8)).toBeCloseTo(0.7 * 56, 6)
  })

  it('зауженные к манжете свободны у колена и собраны у щиколотки, но не облегают её', () => {
    expect(cutGirthAt('tapered', reference, 48)).toBeGreaterThan(40)
    expect(cutGirthAt('tapered', reference, 8)).toBeCloseTo(0.5 * 56, 6)
    expect(cutGirthAt('tapered', reference, 8)).toBeLessThan(cutGirthAt('straight', reference, 8))
  })
})

describe('widenLegSection', () => {
  // Сечение голени радиуса 4 см справа от середины тела (центр x = 6).
  const radii = Array.from({ length: 48 }, () => 4)
  const calf: Section = { y: 30, girth: 2 * Math.PI * 4, depthRatio: 1, centerX: 6, radii }

  it('расширяет до обхвата кроя только наружу и делает складки глубже', () => {
    const { section, foldBoost } = widenLegSection(calf, 40, 2)
    expect(section.girth).toBeCloseTo(38, 6)
    expect(section.radii!.every((radius, k) => radius >= radii[k]!)).toBe(true)
    expect(foldBoost).toBeGreaterThan(1)
  })

  it('внутренняя сторона не заходит за середину тела', () => {
    const { section } = widenLegSection(calf, 60, 0)
    // Направление к середине тела (−X) — половина окружности.
    expect(section.radii![24]).toBeLessThanOrEqual(6)
  })

  it('нога с запасом шире кроя — сечение без изменений', () => {
    expect(widenLegSection(calf, 20, 2).section).toBe(calf)
  })
})

describe('брюки на теле', () => {
  const body = humanBodyModel(
    model,
    fitHuman(model, {
      gender: 'female',
      heightCm: 168,
      weightKg: 60,
      chestCm: 90,
      waistCm: 70,
      hipsCm: 96,
    }),
  )
  const option: SizeOption = {
    size_label: 'M',
    size_order: 0,
    score: 0,
    zones: (['chest', 'waist', 'hips'] as const).map((zone, index) => {
      const bodyCm = [90, 70, 96][index] as number
      return {
        zone,
        body_cm: bodyCm,
        size_min_cm: bodyCm + 1,
        size_max_cm: bodyCm + 5,
        excess_cm: 0,
        fit: 'good' as const,
      }
    }),
  }
  const ringNear = (rings: LoftRing[], y: number) =>
    rings.reduce((best, ring) => (Math.abs(ring.y - y) < Math.abs(best.y - y) ? ring : best))
  const perimeter = (ring: LoftRing) => {
    const radii = outlineRadii(ring, 48)
    return radii.reduce((sum, radius) => sum + (2 * Math.PI * radius) / radii.length, 0)
  }

  it('широкие брюки у щиколотки шире облегающих, а туловищная часть та же', () => {
    const wide = buildGarment(body, 'trousers', option, '#111111', 'product', 'Широкие брюки')
    const skinny = buildGarment(body, 'trousers', option, '#111111', 'product', 'Брюки скинни')
    const ankle = body.landmarks.ankleY + 3
    expect(perimeter(ringNear(wide[1]!.rings, ankle))).toBeGreaterThan(
      perimeter(ringNear(skinny[1]!.rings, ankle)) + 15,
    )
    const hips = body.landmarks.hipsY
    expect(perimeter(ringNear(wide[0]!.rings, hips))).toBeCloseTo(
      perimeter(ringNear(skinny[0]!.rings, hips)),
      6,
    )
  })

  it('верх штанины у края туловищной части выпущен наружу, низ не тронут', () => {
    const parts = buildGarment(body, 'trousers', option, '#111111', 'product', 'Брюки')
    const [torso, leg] = garmentMeshes(parts)
    const joined = coverTorsoEdge(leg!, torso!)
    const layout = leg!.layout!
    let grew = false
    for (let vertex = 0; vertex < layout.rows * layout.columns; vertex += 1) {
      const y = leg!.positions[vertex * 3 + 1]!
      const before = Math.hypot(leg!.positions[vertex * 3]!, leg!.positions[vertex * 3 + 2]!)
      const after = Math.hypot(joined.positions[vertex * 3]!, joined.positions[vertex * 3 + 2]!)
      if (y < body.landmarks.kneeY) expect(after).toBeCloseTo(before, 6)
      if (after > before + 0.05) grew = true
    }
    expect(grew).toBe(true)
  })

  it('вес выпуска: ноль далеко под краем, единица у края, ноль над ним', () => {
    expect(joinWeight(60, 80)).toBe(0)
    expect(joinWeight(80, 80)).toBe(1)
    // Над краем штанина уходит под туловищную часть полого, за JOIN_ABOVE_CM.
    expect(joinWeight(83, 80)).toBeGreaterThan(0)
    expect(joinWeight(80 + JOIN_ABOVE_CM, 80)).toBe(0)
  })
})

describe('штанина заходит на туловищную часть', () => {
  it('сечения продолжаются вверх копиями верхнего до нужной высоты', () => {
    const section = { y: 70, girth: 50, centerX: 8, centerZ: 0, a: 8, b: 8 } as never
    const extended = extendLegTop([section], 76)
    expect(extended.length).toBeGreaterThan(3)
    expect(extended[extended.length - 1]?.y).toBe(76)
    expect(extendLegTop([section], 60)).toHaveLength(1)
  })
})
