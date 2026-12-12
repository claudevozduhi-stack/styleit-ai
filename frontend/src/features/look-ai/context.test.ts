import { describe, expect, it } from 'vitest'
import { outfitCapsule } from '../../tests/fixtures'
import { capsuleStyle, replaceRequest, reviewRequest } from './context'
import { aiInput, comboOutfit } from './testData'

describe('запросы ИИ-замены и разбора', () => {
  it('замена передаёт выбранные размеры, пожелание и образы капсулы', () => {
    const request = replaceRequest(aiInput(comboOutfit), 1, 'cheaper')
    expect(request.style).toBe('office')
    expect(request.occasion).toBe('work')
    expect(request.budget_kzt).toBe(30000)
    expect(request.measurements.chest_cm).toBe(90)
    expect(request.items.map((item) => item.size_label)).toEqual(['M', 'S', 'S'])
    expect(request.replace_product_id).toBe(1)
    expect(request.wish).toBe('cheaper')
    expect(request.capsule_looks).toEqual([
      [1, 2],
      [3, 1, 4],
    ])
    // Свободного текста пользователя в запросе нет.
    expect(Object.keys(request)).not.toContain('comment')
  })

  it('разбор передаёт цветотип и палитру', () => {
    const colorType = {
      season: 'winter' as const,
      title: 'Зима',
      explanation: '',
      palette_hex: ['#000000'],
      avoid_hex: [],
    }
    const request = reviewRequest(aiInput(comboOutfit, { colorType }))
    expect(request.color_season).toBe('winter')
    expect(request.palette_hex).toEqual(['#000000'])
  })

  it('без сохранённых параметров стиль берётся из вещей, повод — на каждый день', () => {
    const request = reviewRequest(aiInput(comboOutfit, { params: null }))
    expect(request.style).toBe('casual')
    expect(request.occasion).toBe('everyday')
    expect(request.color_season).toBeNull()
    expect(capsuleStyle(null, { ...comboOutfit, items: [] })).toBe('casual')
    expect(outfitCapsule.looks).toHaveLength(2)
  })
})
