// Тесты заломов: где ткань мнётся, с какой стороны и как на это влияют натяжение и ткань.
import { describe, expect, it } from 'vitest'
import type { SizeOption } from '../../types/analysis'
import type { ClothingCategory as Category } from '../../types/catalog'
import { applyCreases, creaseWave } from '../avatar/creaseWave'
import { creaseReach, type LoftRing } from '../avatar/loft'
import { buildBodyModel } from '../avatar/sections'
import { buildGarment, type GarmentPart, type GarmentPartKind } from './garment'
import type { Point2 } from '../avatar/meshSlice'
import { ringPoints } from './enclose'
import { LAYER_GAP_CM, buildOutfit } from './layers'
import { CREASE_SEGMENTS, facingWeight } from './wrinkles'

const body = buildBodyModel({
  gender: 'female',
  heightCm: 168,
  weightKg: 60,
  chestCm: 90,
  waistCm: 70,
  hipsCm: 96,
})
const l = body.landmarks

/** Размер, у которого середина диапазона отстоит от мерок на shiftCm во всех зонах. */
function option(shiftCm: number): SizeOption {
  const zone = (name: 'chest' | 'waist' | 'hips', bodyCm: number) => ({
    zone: name,
    body_cm: bodyCm,
    size_min_cm: bodyCm + shiftCm - 3,
    size_max_cm: bodyCm + shiftCm + 3,
    excess_cm: 0,
    fit: 'good' as const,
  })
  return {
    size_label: 'M',
    size_order: 0,
    score: 0,
    zones: [zone('chest', 90), zone('waist', 70), zone('hips', 96)],
  }
}

function part(category: Category, kind: GarmentPartKind, shiftCm = 4): GarmentPart {
  const found = buildGarment(body, category, option(shiftCm), '#445566', 'product').find(
    (each) => each.kind === kind,
  )
  if (!found) throw new Error(`нет детали ${kind}`)
  return found
}

/** Кольцо детали, ближайшее к высоте y. */
function ringNear(rings: LoftRing[], y: number): LoftRing {
  return rings.reduce((best, ring) => (Math.abs(ring.y - y) < Math.abs(best.y - y) ? ring : best))
}

/** Глубина заломов кольца спереди (+Z) и сзади (−Z). */
function frontBack(ring: LoftRing): { front: number; back: number } {
  const creases = ring.creases ?? []
  return {
    front: creases[CREASE_SEGMENTS / 4] ?? 0,
    back: creases[(3 * CREASE_SEGMENTS) / 4] ?? 0,
  }
}

describe('заломы штанин', () => {
  it('у щиколотки ткань собирается сильнее, чем на середине голени', () => {
    const leg = part('jeans', 'leg')
    const ankle = creaseReach(ringNear(leg.rings, l.ankleY))
    const shin = creaseReach(ringNear(leg.rings, (l.ankleY + l.kneeY) / 2 + 4))
    expect(ankle).toBeGreaterThan(0.4)
    expect(ankle).toBeGreaterThan(shin * 3)
  })

  it('под коленом заломы сзади, а не спереди', () => {
    const { front, back } = frontBack(ringNear(part('trousers', 'leg').rings, l.kneeY + 2))
    expect(back).toBeGreaterThan(0.15)
    expect(back).toBeGreaterThan(front * 4)
  })

  it('тесный размер разглаживает заломы, но не до конца', () => {
    const loose = creaseReach(ringNear(part('jeans', 'leg', 4).rings, l.ankleY))
    const tight = creaseReach(ringNear(part('jeans', 'leg', -12).rings, l.ankleY))
    expect(tight).toBeLessThanOrEqual(loose)
    expect(tight).toBeGreaterThan(0)
  })
})

describe('заломы рукавов и туловища', () => {
  it('длинный рукав мнётся на сгибе локтя спереди', () => {
    const { front, back } = frontBack(ringNear(part('shirt', 'sleeve').rings, l.elbowY))
    expect(front).toBeGreaterThan(0.2)
    expect(front).toBeGreaterThan(back * 4)
  })

  it('короткий рукав футболки гладкий', () => {
    expect(part('tshirt', 'sleeve').rings.every((ring) => !ring.creases)).toBe(true)
  })

  it('свободный верх мнётся на талии по бокам; у юбки поперечных заломов нет', () => {
    const waist = ringNear(part('hoodie', 'torso', 10).rings, l.waistY)
    const side = waist.creases?.[0] ?? 0
    expect(side).toBeGreaterThan(frontBack(waist).front * 4)
    expect(part('skirt', 'torso').rings.every((ring) => !ring.creases)).toBe(true)
  })

  it('у низа длинной штанины залом спереди глубже, чем сзади, и не выше 10 см', () => {
    const leg = part('trousers', 'leg')
    const hem = ringNear(leg.rings, l.ankleY + 1)
    const { front, back } = frontBack(hem)
    expect(front).toBeGreaterThan(back * 1.5)
    expect(back).toBeGreaterThan(0)
    expect(ringNear(leg.rings, l.ankleY + 13).creases?.some((depth) => depth > 0.05) ?? false).toBe(
      false,
    )
    expect(facingWeight('break', Math.PI / 2)).toBeCloseTo(1)
  })

  it('кожа мнётся меньше трикотажа', () => {
    expect(facingWeight('sides', 0)).toBeCloseTo(1)
    const knit = creaseReach(ringNear(part('hoodie', 'sleeve').rings, l.elbowY))
    const leather = creaseReach(ringNear(part('jacket', 'sleeve').rings, l.elbowY))
    expect(leather).toBeLessThan(knit)
  })
})

describe('форма заломов', () => {
  it('волна в пределах 0..1 и одинакова при каждой перерисовке', () => {
    for (let y = 0; y < 20; y += 0.7) {
      const value = creaseWave(y, y * 0.3, 1.1)
      expect(value).toBeGreaterThanOrEqual(0)
      expect(value).toBeLessThanOrEqual(1)
      expect(creaseWave(y, y * 0.3, 1.1)).toBe(value)
    }
  })

  it('заломы только отодвигают ткань наружу', () => {
    const outline: Array<[number, number]> = Array.from({ length: 48 }, (_, k) => {
      const angle = (2 * Math.PI * k) / 48
      return [3 + 10 * Math.cos(angle), -2 + 8 * Math.sin(angle)]
    })
    const { outline: creased, depths } = applyCreases(outline, [3, -2], 5, Array(48).fill(0.6), 0)
    creased.forEach(([x, z], k) => {
      const [baseX, baseZ] = outline[k] as [number, number]
      const grown = Math.hypot(x - 3, z + 2) - Math.hypot(baseX - 3, baseZ + 2)
      expect(grown).toBeCloseTo(depths[k] as number, 6)
      expect(grown).toBeGreaterThanOrEqual(0)
    })
  })
})

/** Лежит ли точка внутри многоугольника (луч по +X). */
function inside(polygon: Point2[], [x, z]: Point2): boolean {
  let result = false
  polygon.forEach(([x1, z1], index) => {
    const [x2, z2] = polygon[(index + 1) % polygon.length] as Point2
    if (z1 > z !== z2 > z && x < ((x2 - x1) * (z - z1)) / (z2 - z1) + x1) result = !result
  })
  return result
}

describe('слои с заломами', () => {
  it('тесный рукав куртки охватывает рукав рубашки вместе с заломом на локте', () => {
    const [shirt, jacket] = buildOutfit(
      body,
      [
        { category: 'shirt', colorHex: '#ffffff', option: option(10) },
        { category: 'jacket', colorHex: '#000000', option: option(-4) },
      ],
      'product',
    )
    const sleeve = (parts: GarmentPart[] | undefined) => parts?.find((p) => p.kind === 'sleeve')
    const inner = ringNear(sleeve(shirt)?.rings ?? [], l.elbowY)
    const outer = ringNear(sleeve(jacket)?.rings ?? [], inner.y)
    expect(creaseReach(inner)).toBeGreaterThan(0.2)
    expect(Math.abs(outer.y - inner.y)).toBeLessThan(0.01)
    const outline = ringPoints(outer, 0)
    const reach = inner.foldDepth + creaseReach(inner) + LAYER_GAP_CM / 2
    for (const point of ringPoints(inner, reach - 0.05)) expect(inside(outline, point)).toBe(true)
  })
})
