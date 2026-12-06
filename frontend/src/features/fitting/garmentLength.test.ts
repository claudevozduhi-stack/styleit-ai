// Тесты длины вещи по названию: мини, миди и макси у юбок и платьев, укороченный верх,
// длинная парка. Длина меняет только высоту низа, запас на груди остаётся тем же.
import { describe, expect, it } from 'vitest'
import type { SizeOption } from '../../types/analysis'
import type { LoftRing } from '../avatar/loft'
import { buildBodyModel } from '../avatar/sections'
import { buildGarment } from './garment'
import { garmentLengthFor, skirtHemY } from './garmentLength'

const body = buildBodyModel({
  gender: 'female',
  heightCm: 168,
  weightKg: 60,
  chestCm: 90,
  waistCm: 70,
  hipsCm: 96,
})
const l = body.landmarks

/** Размер, который сидит хорошо во всех зонах. */
const option: SizeOption = {
  size_label: 'M',
  size_order: 0,
  score: 0,
  zones: (
    [
      ['chest', 90],
      ['waist', 70],
      ['hips', 96],
    ] as const
  ).map(([zone, bodyCm]) => ({
    zone,
    body_cm: bodyCm,
    size_min_cm: bodyCm + 1,
    size_max_cm: bodyCm + 5,
    excess_cm: 0,
    fit: 'good' as const,
  })),
}

/** Нижнее и верхнее кольцо туловищной детали вещи. */
function torsoSpan(category: Parameters<typeof buildGarment>[1], title: string) {
  const rings = (
    buildGarment(body, category, option, '#888888', 'product', title)[0] as {
      rings: LoftRing[]
    }
  ).rings
  const ys = rings.map((ring) => ring.y)
  return { bottom: Math.min(...ys), top: Math.max(...ys), rings }
}

describe('длина по названию', () => {
  it('узнаёт мини, миди, макси, укороченный верх и длинную куртку', () => {
    expect(garmentLengthFor('dress', 'Трикотажное платье макси в рубчик')).toBe('maxi')
    expect(garmentLengthFor('dress', 'Длинный сарафан с воланами')).toBe('maxi')
    expect(garmentLengthFor('skirt', 'Плиссированная юбка миди')).toBe('midi')
    expect(garmentLengthFor('skirt', 'Короткая юбка-трапеция с воланом')).toBe('mini')
    expect(garmentLengthFor('tshirt', 'Укороченная облегающая футболка')).toBe('cropped')
    expect(garmentLengthFor('jacket', 'Длинная утеплённая парка с капюшоном')).toBe('long')
  })

  it('без слов о длине — длина фасона; брюки длину из названия не берут', () => {
    expect(garmentLengthFor('skirt', 'Прямая юбка до колена со шлицей')).toBe('regular')
    expect(garmentLengthFor('jacket', 'Стёганый пуховик с капюшоном')).toBe('regular')
    expect(garmentLengthFor('trousers', 'Длинные брюки')).toBe('regular')
  })

  it('мини выше колена, миди ниже колена, макси у щиколотки', () => {
    const mini = skirtHemY('mini', l) as number
    const midi = skirtHemY('midi', l) as number
    const maxi = skirtHemY('maxi', l) as number
    expect(mini).toBeGreaterThan(l.kneeY)
    expect(mini).toBeLessThan(l.crotchY)
    expect(midi).toBeLessThan(l.kneeY)
    expect(midi).toBeGreaterThan(maxi)
    expect(maxi).toBeGreaterThan(l.ankleY)
    expect(skirtHemY('regular', l)).toBeNull()
  })
})

describe('длина на теле', () => {
  it('подол макси ниже обычного платья, мини — выше; верх тот же', () => {
    const regular = torsoSpan('dress', 'Платье')
    const maxi = torsoSpan('dress', 'Платье макси')
    const mini = torsoSpan('dress', 'Платье мини')
    expect(maxi.bottom).toBeLessThan(regular.bottom - 20)
    expect(mini.bottom).toBeGreaterThan(regular.bottom + 10)
    expect(maxi.top).toBeCloseTo(regular.top, 6)
  })

  it('длина не меняет посадку: обхват на груди тот же', () => {
    const regular = torsoSpan('dress', 'Платье').rings
    const maxi = torsoSpan('dress', 'Платье макси').rings
    const near = (rings: LoftRing[]) =>
      rings.reduce((best, ring) =>
        Math.abs(ring.y - l.chestY) < Math.abs(best.y - l.chestY) ? ring : best,
      )
    expect(near(maxi).a).toBeCloseTo(near(regular).a, 6)
    expect(near(maxi).b).toBeCloseTo(near(regular).b, 6)
  })

  it('укороченная футболка заканчивается выше талии, длинная парка — ниже шага', () => {
    expect(torsoSpan('tshirt', 'Укороченная футболка').bottom).toBeGreaterThan(l.waistY)
    expect(torsoSpan('tshirt', 'Футболка').bottom).toBeLessThan(l.waistY)
    expect(torsoSpan('jacket', 'Длинная парка').bottom).toBeLessThan(l.crotchY - 10)
  })
})
