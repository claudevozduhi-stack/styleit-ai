// Тесты шейдера волос: код встаёт в шейдер three.js в нужных местах.
import { ShaderLib } from 'three'
import { describe, expect, it } from 'vitest'
import type { PatchableShader } from './reverseShader'
import { patchHairShader } from './hairShader'
import { SKIN_TONES, SKIN_TONE_ORDER } from './skinTone'
import { hexToRgb } from './colors'

/** Свежая копия шейдера MeshPhysicalMaterial. */
function physicalShader(): PatchableShader {
  return {
    vertexShader: ShaderLib.physical.vertexShader,
    fragmentShader: ShaderLib.physical.fragmentShader,
    uniforms: {},
  }
}

describe('шейдер волос', () => {
  it('передаёт край, долю света и направление прядей во фрагментный шейдер', () => {
    const shader = physicalShader()
    patchHairShader(shader)
    expect(shader.vertexShader).toContain('attribute float hairEdge;')
    expect(shader.vertexShader).toContain('attribute float hairShade;')
    expect(shader.vertexShader).toContain('vHairFlow = tangent.xyz;')
    expect(shader.fragmentShader).toContain('varying vec3 vHairFlow;')
  })

  it('рисует пряди и неровный край до цвета вершин, шершавость — после карты шершавости', () => {
    const shader = physicalShader()
    patchHairShader(shader)
    const fragment = shader.fragmentShader
    const color = fragment.indexOf('if (vHairEdge < hairCut) discard;')
    expect(color).toBeGreaterThan(-1)
    expect(color).toBeLessThan(fragment.indexOf('#include <color_fragment>'))
    const roughness = fragment.indexOf('roughnessFactor = clamp(roughnessFactor + 0.35')
    expect(roughness).toBeGreaterThan(fragment.indexOf('#include <roughnessmap_fragment>'))
    // Блик гасится внутри причёски после того, как three.js посчитал цвет блика.
    const specular = fragment.indexOf('material.specularColor *= hairGloss;')
    expect(specular).toBeGreaterThan(fragment.indexOf('#include <lights_physical_fragment>'))
  })

  it('без нужных фрагментов three.js — понятная ошибка, а не сломанный шейдер', () => {
    expect(() => patchHairShader({ vertexShader: '', fragmentShader: '', uniforms: {} })).toThrow(
      /В шейдере волос нет/,
    )
  })
})

describe('цвет волос по тону кожи', () => {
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
