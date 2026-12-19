// Тесты вещей Mango по названию: длина рукава (лонгслив, майка, короткий рукав), джемперы
// и свитшоты без капюшона, поло с короткой планкой, пальто и тренчи с лацканами,
// двубортный пиджак, бомбер до бёдер, брюки клёш, баллоны, укороченные и кюлоты.
import { describe, expect, it } from 'vitest'
import type { SizeOption } from '../../types/analysis'
import type { ClothingCategory } from '../../types/catalog'
import { buildBodyModel } from '../avatar/sections'
import { collarKindFor } from './collars'
import { buildGarment, type GarmentPart } from './garment'
import { garmentLengthFor, legHemY } from './garmentLength'
import { cutGirthAt, legCutFor } from './legCut'
import { necklineFor } from './neckline'
import { sleeveLengthFor } from './sleeves'
import { strapSpecFor } from './straps'
import { titleDetailsFor } from './titleDetails'
import { creaseZones } from './wrinkles'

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

/** Детали вещи на теле. */
function parts(category: ClothingCategory, title: string): GarmentPart[] {
  return buildGarment(body, category, option, '#888888', 'product', title)
}

/** Самая низкая высота колец деталей вида kind. */
function lowest(category: ClothingCategory, title: string, kind: GarmentPart['kind']): number {
  const ys = parts(category, title)
    .filter((part) => part.kind === kind)
    .flatMap((part) => part.rings.map((ring) => ring.y))
  return Math.min(...ys)
}

/** Самая высокая высота колец туловищной детали. */
function torsoTop(category: ClothingCategory, title: string): number {
  const torso = parts(category, title).find((part) => part.kind === 'torso') as GarmentPart
  return Math.max(...torso.rings.map((ring) => ring.y))
}

describe('рукав по названию', () => {
  it('лонгслив с длинным рукавом, майка без рукавов, джемпер с коротким', () => {
    expect(sleeveLengthFor('tshirt', 'Лонгслив в полоску')).toBe('long')
    expect(sleeveLengthFor('tshirt', 'Хлопковая майка slim fit')).toBe('none')
    expect(sleeveLengthFor('hoodie', 'Шерстяной джемпер с короткими рукавами')).toBe('short')
    expect(sleeveLengthFor('tshirt', 'Футболка в полоску')).toBeNull()
    expect(sleeveLengthFor('dress', 'Платье с длинными рукавами')).toBeNull()
  })

  it('рукав лонгслива доходит до запястья, у футболки — выше локтя', () => {
    expect(lowest('tshirt', 'Лонгслив в полоску', 'sleeve')).toBeLessThan(l.wristY + 3)
    expect(lowest('tshirt', 'Футболка в полоску', 'sleeve')).toBeGreaterThan(l.elbowY)
    expect(lowest('hoodie', 'Джемпер с короткими рукавами', 'sleeve')).toBeGreaterThan(l.elbowY)
  })

  it('майка без рукавов: верх у плеч и широкие лямки', () => {
    const tank = parts('tshirt', 'Хлопковая майка slim fit')
    expect(tank.some((part) => part.kind === 'sleeve')).toBe(false)
    expect(torsoTop('tshirt', 'Хлопковая майка slim fit')).toBeCloseTo(l.shoulderY, 0)
    expect(strapSpecFor('tshirt', 'Хлопковая майка slim fit')?.widthCm).toBeGreaterThan(3)
    expect(strapSpecFor('tshirt', 'Футболка')).toBeNull()
  })
})

describe('горловина трикотажа', () => {
  it('у джемпера, свитера и толстовки без слова «капюшон» капюшона нет', () => {
    expect(collarKindFor('hoodie', 'Кашемировый джемпер')).toBe('none')
    expect(collarKindFor('hoodie', 'Джемпер с круглым вырезом')).toBe('none')
    expect(collarKindFor('hoodie', 'Хлопковая толстовка с принтом')).toBe('none')
    expect(collarKindFor('hoodie', 'Хлопковая толстовка с принтом и капюшоном')).toBe('hood')
    expect(collarKindFor('hoodie', 'Худи из хлопка')).toBe('hood')
  })

  it('высокий воротник, поло, лацканы и воротник на молнии', () => {
    expect(collarKindFor('hoodie', 'Шерстяной свитер с высоким воротником')).toBe('mock')
    expect(collarKindFor('hoodie', 'Кардиган с высоким воротником')).toBe('stand')
    expect(necklineFor('hoodie', 'Кардиган с высоким воротником')).toBeNull()
    expect(collarKindFor('hoodie', 'Джемпер-поло comfort stretch')).toBe('shirt')
    expect(collarKindFor('hoodie', 'Кардиган в рубчик с лацканами')).toBe('lapels')
    expect(collarKindFor('hoodie', 'Хлопковая толстовка с воротником на молнии')).toBe('stand')
  })

  it('джемпер без воротника заканчивается у основания шеи, худи — выше', () => {
    expect(torsoTop('hoodie', 'Кашемировый джемпер')).toBeCloseTo(l.neckBaseY, 0)
    expect(torsoTop('hoodie', 'Худи из хлопка')).toBeGreaterThan(l.neckBaseY + 1)
  })

  it('застёжки: у кардигана пуговицы, у поло короткая планка или молния', () => {
    expect(titleDetailsFor('hoodie', 'Кардиган из шерсти и альпаки').closure).toBe('buttons')
    expect(titleDetailsFor('hoodie', 'Кардиган из смесовой шерсти на молнии').closure).toBe('zip')
    expect(titleDetailsFor('tshirt', 'Хлопковое поло regular fit').closure).toBe('placket')
    expect(titleDetailsFor('tshirt', 'Поло Coolmax на молнии').closure).toBe('quarterZip')
    expect(titleDetailsFor('hoodie', 'Эластичный джемпер на молнии').closure).toBe('quarterZip')
    expect(collarKindFor('tshirt', 'Хлопковое поло regular fit')).toBe('shirt')
  })

  it('«в полоску» — не поло', () => {
    expect(collarKindFor('tshirt', 'Футболка в полоску')).toBe('none')
    expect(titleDetailsFor('tshirt', 'Полосатая футболка с вышивкой').closure).toBe('none')
  })
})

describe('куртки, пальто и пиджаки', () => {
  it('пальто и тренч с лацканами на пуговицах, «воронка» и стойка — стойка', () => {
    expect(collarKindFor('jacket', 'Миди-тренч с поясом')).toBe('lapels')
    expect(collarKindFor('jacket', 'Двубортное пальто из шерсти')).toBe('lapels')
    expect(titleDetailsFor('jacket', 'Двубортное пальто из шерсти').closure).toBe('buttons')
    expect(collarKindFor('jacket', 'Шерстяное пальто с воротником-воронкой')).toBe('stand')
    expect(collarKindFor('jacket', 'Приталенный жакет с воротником-стойкой')).toBe('stand')
    expect(collarKindFor('jacket', 'Джинсовый тренч с высоким воротником')).toBe('stand')
    expect(collarKindFor('jacket', 'Шерстяная куртка с рубашечным воротником')).toBe('shirt')
    expect(titleDetailsFor('jacket', 'Кожаная куртка на молнии').closure).toBe('zip')
  })

  it('бомбер до бёдер, укороченная куртка — выше талии, обычная — ниже бёдер', () => {
    expect(garmentLengthFor('jacket', 'Шерстяной бомбер')).toBe('hip')
    const bomber = lowest('jacket', 'Шерстяной бомбер', 'torso')
    const regular = lowest('jacket', 'Пиджак прямого кроя', 'torso')
    // Кожаная куртка тоже по бедро, а пиджак ниже.
    expect(garmentLengthFor('jacket', 'Кожаная куртка на молнии')).toBe('hip')
    expect(bomber).toBeGreaterThan(regular + 5)
    expect(bomber).toBeLessThan(l.hipsY)
    expect(lowest('jacket', 'Укороченная куртка на молнии', 'torso')).toBeGreaterThan(l.waistY)
  })
})

describe('брюки', () => {
  const reference = { thighY: 75, thighGirth: 56, kneeY: 48, ankleY: 8 }

  it('узнаёт клёш, баллоны, кюлоты и «узкую полоску» как рисунок', () => {
    expect(legCutFor('trousers', 'Брюки flare с высокой талией')).toBe('flare')
    expect(legCutFor('trousers', 'Расклешенные брюки с высокой талией')).toBe('flare')
    expect(legCutFor('trousers', 'Хлопковые брюки-баллоны')).toBe('balloon')
    expect(legCutFor('jeans', 'Джинсы-кюлоты Catherin с высокой талией')).toBe('wide')
    expect(legCutFor('trousers', 'Костюмные брюки в узкую полоску')).toBe('straight')
    expect(legCutFor('jeans', 'Укороченные джинсы Ben tapered fit')).toBe('skinny')
  })

  it('клёш уже прямых у колена и шире внизу; баллоны шире у колена и уже внизу', () => {
    expect(cutGirthAt('flare', reference, 48)).toBeLessThan(cutGirthAt('straight', reference, 48))
    expect(cutGirthAt('flare', reference, 8)).toBeGreaterThan(cutGirthAt('wide', reference, 8))
    expect(cutGirthAt('balloon', reference, 48)).toBeGreaterThan(cutGirthAt('wide', reference, 48))
    expect(cutGirthAt('balloon', reference, 8)).toBeLessThan(cutGirthAt('straight', reference, 8))
  })

  it('укороченные брюки и кюлоты заканчиваются выше щиколотки', () => {
    expect(garmentLengthFor('trousers', 'Прямые укороченные брюки')).toBe('cropped')
    expect(garmentLengthFor('jeans', 'Джинсы-кюлоты Catherin')).toBe('midi')
    const full = lowest('trousers', 'Прямые брюки', 'leg')
    const cropped = lowest('trousers', 'Прямые укороченные брюки', 'leg')
    const culottes = lowest('jeans', 'Джинсы-кюлоты', 'leg')
    expect(cropped).toBeCloseTo(legHemY('cropped', l) as number, 0)
    expect(cropped).toBeGreaterThan(full + 4)
    expect(culottes).toBeGreaterThan(cropped + 10)
    expect(culottes).toBeLessThan(l.kneeY)
  })

  it('у укороченной штанины нет залома над обувью у щиколотки', () => {
    const legOf = (title: string) =>
      parts('trousers', title).find((part) => part.kind === 'leg') as GarmentPart
    const stack = (title: string) =>
      creaseZones('trousers', legOf(title), l).some((zone) => zone.facing === 'break')
    expect(stack('Прямые брюки')).toBe(true)
    expect(stack('Прямые укороченные брюки')).toBe(false)
  })

  it('джоггеры на резинке со шнурком', () => {
    const details = titleDetailsFor('trousers', 'Джоггеры с поясом на шнурке')
    expect(details.elasticWaist).toBe(true)
    expect(details.drawstring).toBe(true)
    expect(titleDetailsFor('trousers', 'Прямые костюмные брюки').elasticWaist).toBe(false)
  })
})

describe('горловина курток', () => {
  it('пиджак и пальто с лацканами открыты V-вырезом, куртки без примет — с отложным воротником', () => {
    expect(necklineFor('jacket', 'Прямой костюмный пиджак с карманами')?.kind).toBe('v')
    expect(necklineFor('jacket', 'Стёганая куртка')).toBeNull()
    expect(collarKindFor('jacket', 'Куртка из искусственной кожи с карманами')).toBe('shirt')
    expect(collarKindFor('jacket', 'Лёгкий стёганый пуховик на кнопках')).toBe('stand')
  })

  it('у куртки с отложным воротником ткань не поднимается по шее до подбородка', () => {
    const top = (title: string) =>
      Math.max(
        ...(parts('jacket', title).find((part) => part.kind === 'torso')?.rings ?? []).map(
          (ring) => ring.y,
        ),
      )
    expect(top('Куртка из искусственной кожи')).toBeLessThan(top('Стёганая куртка') - 2)
  })
})

describe('воротник рубашки', () => {
  it('рубашка с отложным воротником расстёгнута сверху, со стойкой и поло — нет', () => {
    expect(necklineFor('shirt', 'Приталенная хлопковая рубашка')?.kind).toBe('v')
    expect(necklineFor('shirt', 'Рубашка с воротником-стойкой')).toBeNull()
    expect(necklineFor('tshirt', 'Хлопковое поло regular fit')).toBeNull()
  })

  it('горловина рубашки почти у основания шеи, а не высоко по шее', () => {
    const top = Math.max(
      ...(parts('shirt', 'Рубашка').find((part) => part.kind === 'torso')?.rings ?? []).map(
        (ring) => ring.y,
      ),
    )
    expect(top - l.neckBaseY).toBeLessThan(1)
  })
})
