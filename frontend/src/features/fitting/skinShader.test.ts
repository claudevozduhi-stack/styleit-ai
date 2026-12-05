// Тесты шейдера кожи: код встаёт в шейдер three.js, рассеяние подменяет только рассеянный свет.
import { ShaderLib } from 'three'
import { describe, expect, it } from 'vitest'
import { SKIN_SCATTER, patchSkinShader } from './skinShader'
import type { PatchableShader } from './reverseShader'

/** Свежая копия шейдера MeshPhysicalMaterial. */
function physicalShader(): PatchableShader {
  return {
    vertexShader: ShaderLib.physical.vertexShader,
    fragmentShader: ShaderLib.physical.fragmentShader,
    uniforms: {},
  }
}

describe('шейдер кожи', () => {
  it('передаёт цвета губ и бровей и атрибут областей кожи', () => {
    const shader = physicalShader()
    patchSkinShader(shader, {
      lips: [0.5, 0.2, 0.2],
      brows: [0.05, 0.03, 0.02],
      underwear: [0.03, 0.03, 0.03],
      eyes: { left: [3, 150, 8], right: [-3, 150, 8], radius: 1.45 },
    })
    expect(shader.uniforms.skinLips?.value).toEqual([0.5, 0.2, 0.2])
    expect(shader.uniforms.skinBrows?.value).toEqual([0.05, 0.03, 0.02])
    expect(shader.vertexShader).toContain('attribute vec4 skinRegion;')
    expect(shader.uniforms.skinUnderwear?.value).toEqual([0.03, 0.03, 0.03])
    expect(shader.uniforms.skinBrowScale?.value).toBeCloseTo(1, 5)
    expect(shader.vertexShader).toContain('vSkinRegion = skinRegion;')
  })

  it('цвет кожи меняется до умножения на затенение впадин', () => {
    const shader = physicalShader()
    patchSkinShader(shader, { lips: [0, 0, 0], brows: [0, 0, 0], underwear: [0, 0, 0], eyes: null })
    const skin = shader.fragmentShader.indexOf(
      'diffuseColor.rgb = mix(skinBase, skinFabric, skinCloth);',
    )
    expect(skin).toBeGreaterThan(-1)
    expect(skin).toBeLessThan(shader.fragmentShader.indexOf('#include <color_fragment>'))
  })

  it('рассеяние заменяет только рассеянный прямой свет, блики остаются прежними', () => {
    const shader = physicalShader()
    patchSkinShader(shader, { lips: [0, 0, 0], brows: [0, 0, 0], underwear: [0, 0, 0], eyes: null })
    expect(shader.fragmentShader).not.toContain('#include <lights_physical_pars_fragment>')
    expect(shader.fragmentShader).toContain('skinIrradiance( directLight.direction')
    expect(shader.fragmentShader).toContain('irradiance * BRDF_GGX_Multiscatter')
  })

  it('без глаз (процедурная фигура) бровей нет', () => {
    const shader = physicalShader()
    patchSkinShader(shader, { lips: [0, 0, 0], brows: [0, 0, 0], underwear: [0, 0, 0], eyes: null })
    expect(shader.uniforms.skinBrowScale?.value).toBe(0)
  })

  it('красный рассеивается сильнее зелёного и синего, как в коже', () => {
    expect(SKIN_SCATTER[0]).toBeGreaterThan(SKIN_SCATTER[1])
    expect(SKIN_SCATTER[1]).toBeGreaterThan(SKIN_SCATTER[2])
  })
})
