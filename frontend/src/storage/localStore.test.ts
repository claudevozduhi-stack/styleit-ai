import { beforeEach, describe, expect, it } from 'vitest'
import type { Measurements } from '../types/body'
import {
  loadFittingLocation,
  saveFittingLocation,
  clearAllUserData,
  loadHairColor,
  loadHairStyle,
  saveHairColor,
  saveHairStyle,
  isValidMeasurements,
  loadSkinTone,
  loadMeasurements,
  saveSkinTone,
  saveMeasurements,
  loadCapsuleParams,
  saveCapsuleParams,
} from './localStore'

const sample: Measurements = {
  gender: 'female',
  heightCm: 168,
  weightKg: 58,
  chestCm: 88,
  waistCm: 68,
  hipsCm: 94,
}

describe('localStore', () => {
  beforeEach(() => window.localStorage.clear())

  it('сохраняет и читает мерки', () => {
    expect(saveMeasurements(sample)).toBe(true)
    expect(loadMeasurements()).toEqual(sample)
  })

  it('игнорирует повреждённые данные', () => {
    window.localStorage.setItem('styleit:measurements', '{не json')
    expect(loadMeasurements()).toBeNull()
  })

  it('отклоняет мерки вне диапазона', () => {
    expect(isValidMeasurements({ ...sample, heightCm: 400 })).toBe(false)
    expect(isValidMeasurements({ ...sample, inseamCm: 5 })).toBe(false)
  })

  it('удаляет только свои ключи', () => {
    saveMeasurements(sample)
    window.localStorage.setItem('other-app', 'keep')
    clearAllUserData()
    expect(loadMeasurements()).toBeNull()
    expect(window.localStorage.getItem('other-app')).toBe('keep')
  })

  it('хранит тон кожи, по умолчанию светло-средний, и не верит повреждённому значению', () => {
    expect(loadSkinTone()).toBe('light')
    expect(saveSkinTone('tan')).toBe(true)
    expect(loadSkinTone()).toBe('tan')
    window.localStorage.setItem('styleit:skin-tone', '"золотой"')
    expect(loadSkinTone()).toBe('light')
  })

  it('«Удалить мои данные» стирает и тон кожи', () => {
    saveSkinTone('deep')
    clearAllUserData()
    expect(loadSkinTone()).toBe('light')
  })

  it('хранит локацию примерки, по умолчанию студию, и не верит повреждённому значению', () => {
    expect(loadFittingLocation()).toBe('studio')
    expect(saveFittingLocation('park')).toBe(true)
    expect(loadFittingLocation()).toBe('park')
    window.localStorage.setItem('styleit:fitting-location', '"beach"')
    expect(loadFittingLocation()).toBe('studio')
    saveFittingLocation('loft')
    clearAllUserData()
    expect(loadFittingLocation()).toBe('studio')
  })

  it('хранит причёску и цвет волос, не верит повреждённым значениям и стирает их', () => {
    expect(loadHairStyle()).toBeNull()
    expect(loadHairColor()).toBeNull()
    expect(saveHairStyle('bun')).toBe(true)
    expect(saveHairColor('#5a3a22')).toBe(true)
    expect(loadHairStyle()).toBe('bun')
    expect(loadHairColor()).toBe('#5a3a22')
    window.localStorage.setItem('styleit:hairstyle', '"ирокез"')
    window.localStorage.setItem('styleit:hair-color', '"красный"')
    expect(loadHairStyle()).toBeNull()
    expect(loadHairColor()).toBeNull()
    saveHairStyle('long')
    clearAllUserData()
    expect(loadHairStyle()).toBeNull()
  })
  it('сохраняет стиль и повод капсулы и отбрасывает повреждённые', () => {
    expect(loadCapsuleParams()).toBeNull()
    saveCapsuleParams({ style: 'office', occasion: 'work' })
    expect(loadCapsuleParams()).toEqual({ style: 'office', occasion: 'work' })
    window.localStorage.setItem('styleit:capsule-params', '{"style":"x","occasion":"work"}')
    expect(loadCapsuleParams()).toBeNull()
    saveCapsuleParams({ style: 'casual', occasion: 'date' })
    clearAllUserData()
    expect(loadCapsuleParams()).toBeNull()
  })
})
