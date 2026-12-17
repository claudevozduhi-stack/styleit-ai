// Тесты выбора обуви к образу.
import { describe, expect, it } from 'vitest'
import {
  catalogShoeKind,
  footwearFor,
  footwearKindFor,
  isDarkOutfit,
  type FootwearGarment,
} from './footwear'

const item = (category: FootwearGarment['category'], title: string, colorHex = '#ffffff') => ({
  category,
  title,
  colorHex,
})

describe('обувь к образу', () => {
  it('к пуховику и пальто — ботинки с голенищем, даже с платьем', () => {
    const outfit = [item('dress', 'Платье миди'), item('jacket', 'Лёгкий стёганый пуховик')]
    expect(footwearKindFor(outfit)).toBe('boots')
    expect(footwearFor(outfit, 'female').shaftCm).toBeGreaterThan(0)
    expect(footwearKindFor([item('jacket', 'Шерстяное пальто')])).toBe('boots')
  })

  it('к платью и юбке — балетки с тонкой подошвой', () => {
    expect(footwearKindFor([item('dress', 'Платье из тюля')])).toBe('flats')
    const flats = footwearFor(
      [item('skirt', 'Юбка-трапеция'), item('tshirt', 'Футболка')],
      'female',
    )
    expect(flats.kind).toBe('flats')
    expect(flats.soleCm).toBeLessThan(1.5)
    expect(flats.shaftCm).toBe(0)
  })

  it('к пиджаку и к рубашке с брюками — лоферы; к джинсам и спортивным — кеды', () => {
    expect(footwearKindFor([item('jacket', 'Шерстяной костюмный пиджак')])).toBe('loafers')
    expect(footwearKindFor([item('shirt', 'Рубашка'), item('trousers', 'Прямые брюки')])).toBe(
      'loafers',
    )
    expect(footwearKindFor([item('shirt', 'Рубашка'), item('trousers', 'Спортивные брюки')])).toBe(
      'sneakers',
    )
    expect(footwearKindFor([item('tshirt', 'Футболка'), item('jeans', 'Джинсы')])).toBe('sneakers')
    expect(footwearKindFor([])).toBe('sneakers')
  })

  it('к тёмному образу балетки и ботинки чёрные, к светлому — тёплых оттенков', () => {
    const dark = [item('dress', 'Платье', '#111111')]
    const light = [item('dress', 'Платье', '#f1e9c8')]
    expect(isDarkOutfit(dark)).toBe(true)
    expect(isDarkOutfit(light)).toBe(false)
    expect(footwearFor(dark, 'female').upperHex).not.toBe(footwearFor(light, 'female').upperHex)
    expect(isDarkOutfit([])).toBe(false)
  })

  it('кеды матовые, кожаная обувь блестит', () => {
    const sneakers = footwearFor([item('jeans', 'Джинсы')], 'male')
    const loafers = footwearFor([item('jacket', 'Пиджак')], 'male')
    expect(sneakers.upperRoughness).toBeGreaterThan(loafers.upperRoughness)
  })
})

describe('пара обуви из каталога', () => {
  it('заменяет нейтральную пару: вид по названию, цвет товара', () => {
    const outfit = [
      item('dress', 'Платье миди'),
      item('shoes', 'Кожаные кроссовки с контрастной вставкой', '#ffffff'),
    ]
    const spec = footwearFor(outfit, 'female')
    expect(spec.kind).toBe('sneakers')
    expect(spec.upperHex).toBe('#ffffff')
    expect(spec.soleHex).toBe('#f8f7f4')
  })

  it('мужские туфли — лоферы, женские туфли и босоножки — открытая пара', () => {
    expect(catalogShoeKind('Костюмные туфли из кожи', 'male')).toBe('loafers')
    expect(catalogShoeKind('Бархатные туфли на каблуке', 'female')).toBe('flats')
    expect(catalogShoeKind('Босоножки на каблуке', 'female')).toBe('flats')
    expect(catalogShoeKind('Кожаные ботинки челси', 'male')).toBe('boots')
    expect(catalogShoeKind('Комбинированные кожаные кеды', 'male')).toBe('sneakers')
  })

  it('кожаная пара блестит сильнее текстильной', () => {
    const leather = footwearFor([item('shoes', 'Кожаные кеды', '#111111')], 'male')
    const textile = footwearFor([item('shoes', 'Текстильные кеды', '#111111')], 'male')
    expect(leather.upperRoughness).toBeLessThan(textile.upperRoughness)
    expect(leather.soleHex).toBe('#24201d')
  })
})
