// Тесты отделки ткани: прозрачность и жатая фактура по названию, код шейдера.
import { describe, expect, it } from 'vitest'
import { TEXTURE_UNIT_CM } from '../avatar/loftGrid'
import { PLAIN_FINISH, finishFor, finishProgramKey } from './fabricFinish'
import { fabricPattern } from './fabricPattern'
import { CRINKLE_WIDTH_CM, patchFabricFinish } from './finishShader'
import { patchFabricPattern } from './patternShader'

/** Минимальный шейдер с местами, к которым крепится код отделки и рисунка. */
const shader = () => ({
  vertexShader: '#include <common>\n#include <begin_vertex>\n',
  fragmentShader: '#include <common>\n#include <color_fragment>\n#include <normal_fragment_maps>\n',
  uniforms: {} as Record<string, { value: unknown }>,
})

describe('отделка по названию товара', () => {
  it('тюль, органза и шифон прозрачны, тюль — сильнее всех', () => {
    const tulle = finishFor('Платье из тюля с цветочным принтом').sheerOpacity
    const organza = finishFor('Блузка из органзы').sheerOpacity
    const chiffon = finishFor('Шифоновая блузка').sheerOpacity
    expect(tulle).not.toBeNull()
    expect(tulle!).toBeLessThan(organza!)
    expect(organza!).toBeLessThan(chiffon!)
    expect(chiffon!).toBeLessThan(1)
  })

  it('марлевка и жатый хлопок — жатые, но непрозрачные', () => {
    expect(finishFor('Платье из марлевки со сборками')).toEqual({
      sheerOpacity: null,
      crinkle: true,
    })
    expect(finishFor('Юбка из жатого хлопка').crinkle).toBe(true)
  })

  it('обычные вещи — без отделки', () => {
    expect(finishFor('Прямые брюки ажурной вязки')).toEqual(PLAIN_FINISH)
    expect(finishFor('Флисовое худи с карманом-кенгуру')).toEqual(PLAIN_FINISH)
    expect(finishFor()).toEqual(PLAIN_FINISH)
  })

  it('ключ программы различает прозрачность и заломы', () => {
    const keys = new Set(
      [PLAIN_FINISH, finishFor('тюль'), finishFor('марлевка'), finishFor('жатый шифон')].map(
        finishProgramKey,
      ),
    )
    expect(keys.size).toBe(4)
  })
})

describe('шейдер отделки', () => {
  it('ширина заломов делит единицу развёртки: на шве нет лишнего обрыва', () => {
    const repeats = TEXTURE_UNIT_CM / CRINKLE_WIDTH_CM
    expect(Math.abs(repeats - Math.round(repeats))).toBeLessThan(1e-9)
  })

  it('обычная ткань: шейдер не меняется', () => {
    const patched = shader()
    patchFabricFinish(patched, PLAIN_FINISH, false, 0.01)
    expect(patched).toEqual(shader())
  })

  it('прозрачная ткань без рисунка: непрозрачность из uniform', () => {
    const patched = shader()
    patchFabricFinish(patched, finishFor('тюль'), false, 0.01)
    expect(patched.uniforms.sheerOpacity?.value).toBe(0.45)
    expect(patched.fragmentShader).toContain('mix(sheerOpacity, 1.0, 0.0)')
  })

  it('прозрачная ткань с принтом: краска непрозрачна, рисунок считается раньше', () => {
    const patched = shader()
    patchFabricFinish(patched, finishFor('тюль'), true, 0.01)
    patchFabricPattern(patched, fabricPattern('floral', '#111111'))
    const code = patched.fragmentShader
    expect(code.indexOf('float patternInk')).toBeLessThan(
      code.indexOf('mix(sheerOpacity, 1.0, patternInk)'),
    )
  })

  it('жатая ткань: рельеф после карты нормалей, развёртка объявлена один раз', () => {
    const patched = shader()
    patchFabricFinish(patched, finishFor('марлевка'), true, 0.01)
    patchFabricPattern(patched, fabricPattern('floral', '#f3e3a0'))
    const code = patched.fragmentShader
    expect(patched.uniforms.crinkleUnit?.value).toBe(0.01)
    expect(code.indexOf('#include <normal_fragment_maps>')).toBeLessThan(
      code.indexOf('normal = normalize(normal - gradient)'),
    )
    expect(code.split('varying vec2 vPatternCm;')).toHaveLength(2)
    expect(patched.vertexShader.split('varying vec2 vPatternCm;')).toHaveLength(2)
  })
})
