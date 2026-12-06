// Тесты локаций: проверка значения из хранилища, повороты панорамы и положение солнца.
import { describe, expect, it } from 'vitest'
import {
  CAMERA_VIEW_AZIMUTH_DEG,
  DEFAULT_LOCATION,
  FITTING_LOCATION_ORDER,
  LOCATIONS,
  SHADOW_MIN_ELEVATION_DEG,
  SMALL_SCREEN_MAX_WIDTH_PX,
  bearingVector,
  isFittingLocation,
  locationQueryKey,
  panoramaBackgroundUrl,
  panoramaTurnDeg,
  sunLightPosition,
  turnedBearing,
} from './locations'

describe('locations', () => {
  it('студия по умолчанию и без панорамы, у трёх мест — свои файлы', () => {
    expect(DEFAULT_LOCATION).toBe('studio')
    expect(FITTING_LOCATION_ORDER[0]).toBe(DEFAULT_LOCATION)
    expect(LOCATIONS.studio.panorama).toBeNull()
    const places = FITTING_LOCATION_ORDER.filter((location) => location !== 'studio')
    expect(places).toHaveLength(3)
    for (const location of places) {
      const look = LOCATIONS[location].panorama
      expect(look?.backgroundUrl).toBe(`/locations/${location}-background.jpg`)
      expect(look?.backgroundSmallUrl).toBe(`/locations/${location}-background-small.jpg`)
      expect(look?.lightingUrl).toBe(`/locations/${location}-lighting.hdr`)
    }
  })

  it('на телефоне берёт лёгкий фон, на широком экране — полный', () => {
    const look = LOCATIONS.park.panorama!
    expect(panoramaBackgroundUrl(look, 390)).toBe(look.backgroundSmallUrl)
    expect(panoramaBackgroundUrl(look, SMALL_SCREEN_MAX_WIDTH_PX)).toBe(look.backgroundSmallUrl)
    expect(panoramaBackgroundUrl(look, SMALL_SCREEN_MAX_WIDTH_PX + 1)).toBe(look.backgroundUrl)
    expect(panoramaBackgroundUrl(look, 1440)).toBe(look.backgroundUrl)
  })

  it('принимает только известные локации', () => {
    expect(isFittingLocation('park')).toBe(true)
    expect(isFittingLocation('beach')).toBe(false)
    expect(isFittingLocation(3)).toBe(false)
    expect(isFittingLocation(null)).toBe(false)
  })

  it('ключ запроса один и тот же для сцены и переключателя', () => {
    expect(locationQueryKey('loft')).toEqual(['location', 'loft'])
  })

  it('направление по азимуту и высоте — единичный вектор', () => {
    const [x, y, z] = bearingVector({ azimuthDeg: 90, elevationDeg: 0 })
    expect(x).toBeCloseTo(0)
    expect(y).toBeCloseTo(0)
    expect(z).toBeCloseTo(1)
    expect(bearingVector({ azimuthDeg: 0, elevationDeg: 90 })[1]).toBeCloseTo(1)
  })

  it('поворот ставит выбранный участок панорамы за манекен', () => {
    for (const facingDeg of [0, -18, 162]) {
      const turned = turnedBearing(
        { azimuthDeg: facingDeg, elevationDeg: 0 },
        panoramaTurnDeg(facingDeg),
      )
      expect(turned.azimuthDeg).toBeCloseTo(CAMERA_VIEW_AZIMUTH_DEG)
    }
  })

  it('солнце светит с его стороны и не опускается ниже предела для тени', () => {
    const [x, y, z] = sunLightPosition({ azimuthDeg: 0, elevationDeg: 60 }, 10)
    expect(x).toBeCloseTo(5)
    expect(y).toBeCloseTo(10 * Math.sin(Math.PI / 3))
    expect(z).toBeCloseTo(0)
    const low = sunLightPosition({ azimuthDeg: 0, elevationDeg: 5 }, 10)
    expect(low[1]).toBeCloseTo(10 * Math.sin((SHADOW_MIN_ELEVATION_DEG * Math.PI) / 180))
  })
})
