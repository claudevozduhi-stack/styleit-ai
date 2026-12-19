// Тесты рисунка ткани: рисунок по названию товара, краски по цвету ткани, код шейдера.
import { describe, expect, it } from 'vitest'
import { TEXTURE_UNIT_CM } from '../avatar/loftGrid'
import { hexToRgb, srgbToLinear } from './colors'
import {
  contrastInk,
  fabricPattern,
  inkRatio,
  luminance,
  patternFor,
  patternForGarment,
  type PatternKind,
} from './fabricPattern'
import { PATTERN_STEP_CM, patchFabricPattern, patternProgramKey } from './patternShader'

/** Цвет товара в линейных долях, как его видит шейдер. */
const linear = (hex: string) => hexToRgb(hex).map(srgbToLinear) as [number, number, number]

describe('рисунок по названию товара', () => {
  it.each<[string, PatternKind]>([
    ['Фланелевая рубашка в клетку', 'check'],
    ['Клетчатая юбка', 'check'],
    ['Платье в горошек с драпированным воротником', 'dots'],
    ['Трикотажное платье макси в рубчик', 'rib'],
    ['Сарафан на бретелях с мелким цветочным принтом', 'floral'],
    ['Укороченная облегающая футболка с полосками', 'stripes'],
    ['Тельняшка', 'stripes'],
    ['Рубашка в полоску', 'stripes'],
    ['Прямые брюки ажурной вязки', 'openwork'],
    ['Блейзер в гусиную лапку', 'houndstooth'],
    ['Фланелевая кепка в мелкую «гусиную лапку»', 'houndstooth'],
    ['Джемпер с узором косы', 'cable'],
    ['Джемпер с узором косы из хлопка и лиоцелла', 'cable'],
    ['Свитер с косами', 'cable'],
  ])('«%s» — %s', (title, kind) => {
    expect(patternFor(title)).toBe(kind)
  })

  it.each([
    'Прямые костюмные брюки',
    'Юбка с косым воланом',
    'Футболка с тремя полосками по бокам',
    'Широкие спортивные брюки с полосками внизу',
    'Трикотажные брюки с контрастной полоской',
    'Спортивные брюки с тремя полосками и манжетами',
    'Утеплённая куртка с капюшоном и тремя полосками на рукавах',
    'Футболка с небольшим принтом на груди',
    'Хлопковая футболка с V-образным вырезом',
    '',
  ])('«%s» — однотонная: полоски-отделка и принт на груди не рисунок ткани', (title) => {
    expect(patternFor(title)).toBeNull()
    expect(patternForGarment(title, '#ffffff')).toBeNull()
  })
})

describe('краски рисунка', () => {
  it('на светлой ткани рисунок тёмный, на тёмной — светлый', () => {
    const light = linear('#f3e3a0')
    const dark = linear('#111111')
    expect(luminance(contrastInk(light))).toBeLessThan(luminance(light) / 3)
    expect(luminance(contrastInk(dark))).toBeGreaterThan(0.5)
  })

  it('множитель переводит цвет ткани в цвет краски', () => {
    const base = linear('#7a2333')
    const ink = contrastInk(base)
    const ratio = inkRatio(base, ink)
    ratio.forEach((value, channel) => {
      expect(base[channel]! * value).toBeCloseTo(ink[channel]!, 4)
    })
  })

  it('у почти чёрной ткани множитель ограничен и не бесконечен', () => {
    const ratio = inkRatio([0, 0, 0], [0.8, 0.8, 0.8])
    ratio.forEach((value) => expect(Number.isFinite(value)).toBe(true))
  })

  it('клетка: широкие полосы темнее ткани, тонкие нити светлее', () => {
    const pattern = fabricPattern('check', '#7a2333')
    pattern.inkA.forEach((value) => expect(value).toBeLessThan(1))
    pattern.inkB.forEach((value) => expect(value).toBeGreaterThan(1))
  })
})

describe('шейдер рисунка', () => {
  /** Минимальный шейдер с местами, к которым крепится код рисунка. */
  const shader = () => ({
    vertexShader: '#include <common>\n#include <begin_vertex>\n',
    fragmentShader: '#include <common>\n#include <color_fragment>\n',
    uniforms: {} as Record<string, { value: unknown }>,
  })

  it('по окружности шаг рисунка делит единицу развёртки: рисунок смыкается на шве', () => {
    for (const kind of ['check', 'dots', 'rib', 'floral', 'openwork'] as const) {
      const repeats = TEXTURE_UNIT_CM / PATTERN_STEP_CM[kind]
      expect(Math.abs(repeats - Math.round(repeats))).toBeLessThan(1e-9)
    }
  })

  it.each<PatternKind>([
    'stripes',
    'check',
    'houndstooth',
    'dots',
    'rib',
    'cable',
    'floral',
    'openwork',
  ])('%s: развёртка в сантиметрах, краски в uniform, свой ключ программы', (kind) => {
    const patched = shader()
    const pattern = fabricPattern(kind, '#f3e3a0')
    patchFabricPattern(patched, pattern)
    expect(patched.vertexShader).toContain(`vPatternCm = uv * ${TEXTURE_UNIT_CM.toFixed(1)}`)
    expect(patched.fragmentShader).toContain('diffuseColor.rgb *= paint')
    expect(patched.uniforms.patternInkA?.value).toEqual([...pattern.inkA])
    expect(patternProgramKey(pattern)).toBe(`pattern-${kind}`)
  })

  it('ажур — сквозные дырочки через alpha, принт — доля краски для прозрачной ткани', () => {
    const openwork = shader()
    patchFabricPattern(openwork, fabricPattern('openwork', '#111111'))
    expect(openwork.fragmentShader).toContain('diffuseColor.a *=')
    const floral = shader()
    patchFabricPattern(floral, fabricPattern('floral', '#111111'))
    expect(floral.fragmentShader).toContain('float patternInk = 0.0;')
    expect(floral.fragmentShader).toMatch(/patternInk = mix\(/)
  })

  it('однотонная ткань — отдельный ключ программы без рисунка', () => {
    expect(patternProgramKey(null)).toBe('plain')
  })
})

describe('гусиная лапка', () => {
  it('на тёмной ткани серая нить, а не белая: чёрный пиджак издалека остаётся тёмным', () => {
    const black = fabricPattern('houndstooth', '#111111')
    const check = fabricPattern('check', '#111111')
    // Множитель цвета: во сколько раз краска светлее ткани.
    expect(black.inkA[0]).toBeGreaterThan(1)
    expect(black.inkA[0]).toBeLessThan(fabricPattern('dots', '#111111').inkA[0])
    expect(check.kind).toBe('check')
  })
})
