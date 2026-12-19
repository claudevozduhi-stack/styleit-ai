// Тесты деталей по названию: застёжки, карманы, резинка, манжеты и полосы товаров каталога.
import { describe, expect, it } from 'vitest'
import type { Category } from '../../types/catalog'
import { titleDetailsFor, type Closure, type PocketKind } from './titleDetails'

describe('застёжка и карманы', () => {
  it.each<[Category, string, Closure, PocketKind]>([
    ['hoodie', 'Флисовое худи с карманом-кенгуру', 'none', 'kangaroo'],
    ['hoodie', 'Толстовка на молнии с капюшоном', 'zip', 'split'],
    ['hoodie', 'Свитшот свободного кроя с круглым вырезом', 'none', 'none'],
    ['hoodie', 'Свитшот с отложным воротником на молнии', 'quarterZip', 'none'],
    ['hoodie', 'Тонкий трикотажный кардиган на пуговицах', 'buttons', 'none'],
    ['hoodie', 'Приталенная олимпийка на молнии с воротником-стойкой', 'zip', 'none'],
    ['jacket', 'Лёгкий стёганый пуховик на кнопках', 'snaps', 'none'],
    ['jacket', 'Длинная утеплённая парка с капюшоном', 'zip', 'none'],
    ['shirt', 'Рубашка свободного кроя с нагрудным карманом', 'none', 'chest'],
    ['shirt', 'Джинсовая рубашка с накладными карманами', 'none', 'patchPair'],
    ['shirt', 'Фланелевая рубашка в клетку', 'none', 'none'],
    ['jacket', 'Джинсовая куртка с карманами', 'metalButtons', 'patchPair'],
    ['jacket', 'Джинсовая куртка из хлопка', 'metalButtons', 'patchPair'],
    ['jacket', 'Джинсовая куртка с клевантами', 'buttons', 'patchPair'],
    ['jacket', 'Джинсовая куртка на молнии', 'zip', 'none'],
    ['jacket', 'Джинсовый бомбер', 'zip', 'none'],
  ])('%s «%s» — %s, %s', (category, title, closure, pocket) => {
    const details = titleDetailsFor(category, title)
    expect(details.closure).toBe(closure)
    expect(details.pocket).toBe(pocket)
  })
})

describe('брюки', () => {
  it('резинка в поясе, шнурок только у спортивных, манжеты внизу', () => {
    const sport = titleDetailsFor('trousers', 'Широкие спортивные брюки на резинке')
    expect(sport.elasticWaist).toBe(true)
    expect(sport.drawstring).toBe(true)
    const plain = titleDetailsFor('trousers', 'Прямые брюки с эластичным поясом')
    expect(plain.elasticWaist).toBe(true)
    expect(plain.drawstring).toBe(false)
    expect(
      titleDetailsFor('trousers', 'Спортивные брюки с тремя полосками и манжетами').cuffedLegs,
    ).toBe(true)
    expect(titleDetailsFor('trousers', 'Хлопковые брюки-чинос')).toMatchObject({
      elasticWaist: false,
      cuffedLegs: false,
      stripe: null,
    })
  })
})

describe('контрастные полосы', () => {
  it('лампас по боку — одна полоса, вставки — шире и серые', () => {
    const stripe = titleDetailsFor('trousers', 'Трикотажные брюки с контрастной полоской').stripe
    expect(stripe).toMatchObject({ place: 'side', color: null })
    const insert = titleDetailsFor(
      'trousers',
      'Спортивные брюки с манжетами и серыми вставками по бокам',
    ).stripe!
    expect(insert.widthCm).toBeGreaterThan(stripe!.widthCm)
    expect(insert.color).not.toBeNull()
  })

  it('полосы на рукавах и канты — по рукаву, кант узкий', () => {
    expect(
      titleDetailsFor('jacket', 'Утеплённая куртка с капюшоном и тремя полосками на рукавах').stripe
        ?.place,
    ).toBe('sleeve')
    const piping = titleDetailsFor('tshirt', 'Футболка с контрастными кантами на рукавах').stripe!
    expect(piping.place).toBe('sleeve')
    expect(piping.widthCm).toBeLessThan(1)
  })

  it('рисунок в полоску и полоски внизу — не лампас', () => {
    expect(
      titleDetailsFor('tshirt', 'Укороченная облегающая футболка с полосками').stripe,
    ).toBeNull()
    expect(
      titleDetailsFor('trousers', 'Широкие спортивные брюки с полосками внизу').stripe,
    ).toBeNull()
    expect(titleDetailsFor('shirt', 'Рубашка в полоску').stripe).toBeNull()
  })
})
