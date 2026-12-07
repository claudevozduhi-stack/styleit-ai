// Тесты шейдера волос: пряди считаются по направлению tangent и красят цвет волос.
import { ShaderLib } from 'three'
import { describe, expect, it } from 'vitest'
import { hexToRgb } from './colors'
import { patchHairShader } from './hairShader'
import { SKIN_TONES, SKIN_TONE_ORDER } from './skinTone'

describe('шейдер волос', () => {
  it('передаёт положение и направление пряди и затемняет пряди после цвета вершин', () => {
    const shader = {
      vertexShader: ShaderLib.physical.vertexShader,
      fragmentShader: ShaderLib.physical.fragmentShader,
      uniforms: {},
    }
    patchHairShader(shader)
    expect(shader.vertexShader).toContain('vHairDirection = tangent.xyz;')
    const strands = shader.fragmentShader.indexOf('diffuseColor.rgb *= 1.0 -')
    expect(strands).toBeGreaterThan(shader.fragmentShader.indexOf('#include <color_fragment>'))
  })
})

describe('цвет волос по тону кожи (пока цветотип не определён)', () => {
  it('у каждого тона есть цвет волос, темнее кожи', () => {
    const luma = (hex: string) => {
      const [r, g, b] = hexToRgb(hex)
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    for (const tone of SKIN_TONE_ORDER) {
      const look = SKIN_TONES[tone]
      expect(look.hair).toMatch(/^#[0-9a-f]{6}$/)
      expect(luma(look.hair)).toBeLessThan(luma(look.skin))
    }
  })
})
