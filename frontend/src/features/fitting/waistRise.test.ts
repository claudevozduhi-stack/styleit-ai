// Тесты посадки пояса брюк по названию.
import { describe, expect, it } from 'vitest'
import { buildBodyModel } from '../avatar/sections'
import { waistRiseFor, waistlineY } from './waistRise'

const body = buildBodyModel({
  gender: 'female',
  heightCm: 168,
  weightKg: 60,
  chestCm: 90,
  waistCm: 70,
  hipsCm: 96,
})
const l = body.landmarks

describe('посадка пояса', () => {
  it('узнаёт высокую и низкую посадку, остальные брюки — обычной посадки', () => {
    expect(waistRiseFor('jeans', 'Прямые джинсы с высокой посадкой')).toBe('high')
    expect(waistRiseFor('trousers', 'Брюки flare с высокой талией')).toBe('high')
    expect(waistRiseFor('jeans', 'Джинсы с низкой посадкой и контрастными швами')).toBe('low')
    expect(waistRiseFor('trousers', 'Прямые костюмные брюки')).toBe('mid')
    expect(waistRiseFor('skirt', 'Юбка с высокой посадкой')).toBeNull()
    expect(waistRiseFor('tshirt', 'Футболка')).toBeNull()
  })

  it('высокая — на талии, обычная ниже, низкая ещё ниже, но выше линии бёдер', () => {
    const high = waistlineY('high', l, body.heightCm)
    const mid = waistlineY('mid', l, body.heightCm)
    const low = waistlineY('low', l, body.heightCm)
    expect(high).toBeGreaterThanOrEqual(l.waistY)
    expect(mid).toBeLessThan(l.waistY - 2)
    expect(low).toBeLessThan(mid - 2)
    expect(low).toBeGreaterThan(l.hipsY)
  })
})
