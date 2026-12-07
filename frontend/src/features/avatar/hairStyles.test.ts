// Тесты каталога причёсок: набор для каждой фигуры и запасной вариант для чужой причёски.
import { describe, expect, it } from 'vitest'
import { HAIR_STYLES, hairStylesFor, isHairStyleId, resolveHairStyle } from './hairStyles'

describe('каталог причёсок', () => {
  it('восемь женских и шесть мужских причёсок, идентификаторы не повторяются', () => {
    expect(hairStylesFor('female').map((style) => style.label)).toEqual([
      'Пикси',
      'Каре',
      'До плеч',
      'Длинные',
      'Волнистые',
      'Кудрявые',
      'Хвост',
      'Пучок',
    ])
    expect(hairStylesFor('male').map((style) => style.label)).toEqual([
      'Лысая',
      'Ёжик',
      'Классика',
      'Средняя',
      'Волнистая',
      'Кудрявая',
    ])
    expect(new Set(HAIR_STYLES.map((style) => style.id)).size).toBe(HAIR_STYLES.length)
  })

  it('чужая для фигуры, неизвестная или пустая причёска заменяется причёской по умолчанию', () => {
    expect(resolveHairStyle('female', 'long').id).toBe('long')
    expect(resolveHairStyle('male', 'long').id).toBe('classic')
    expect(resolveHairStyle('female', 'ирокез').id).toBe('medium')
    expect(resolveHairStyle('female', null).id).toBe('medium')
  })

  it('проверяет значения из хранилища', () => {
    expect(isHairStyleId('bun')).toBe(true)
    expect(isHairStyleId('dreadlocks')).toBe(false)
    expect(isHairStyleId(42)).toBe(false)
  })
})
