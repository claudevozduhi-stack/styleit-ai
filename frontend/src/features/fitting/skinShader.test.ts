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
  it('передаёт цвет белья и атрибут областей кожи', () => {
    const shader = physicalShader()
    patchSkinShader(shader, { underwear: [0.03, 0.03, 0.03] })
    expect(shader.vertexShader).toContain('attribute vec4 skinRegion;')
    expect(shader.uniforms.skinUnderwear?.value).toEqual([0.03, 0.03, 0.03])
    expect(shader.vertexShader).toContain('vSkinRegion = skinRegion;')
  })

  it('цвет кожи меняется до умножения на затенение впадин', () => {
    const shader = physicalShader()
    patchSkinShader(shader, { underwear: [0, 0, 0] })
    const skin = shader.fragmentShader.indexOf(
      'diffuseColor.rgb = mix(skinBase, skinFabric, skinCloth);',
    )
    expect(skin).toBeGreaterThan(-1)
    expect(skin).toBeLessThan(shader.fragmentShader.indexOf('#include <color_fragment>'))
  })

  it('рассеяние заменяет только рассеянный прямой свет, блики остаются прежними', () => {
    const shader = physicalShader()
    patchSkinShader(shader, { underwear: [0, 0, 0] })
    expect(shader.fragmentShader).not.toContain('#include <lights_physical_pars_fragment>')
    expect(shader.fragmentShader).toContain('skinIrradiance( directLight.direction')
    expect(shader.fragmentShader).toContain('irradiance * BRDF_GGX_Multiscatter')
  })

  it('у манекена нет губ, бровей и ресниц', () => {
    const shader = physicalShader()
    patchSkinShader(shader, { underwear: [0, 0, 0] })
    expect(shader.fragmentShader).not.toContain('skinLips')
    expect(shader.fragmentShader).not.toContain('skinBrow')
    expect(shader.fragmentShader).not.toContain('skinLashes')
  })

  it('красный рассеивается сильнее зелёного и синего, как в коже', () => {
    expect(SKIN_SCATTER[0]).toBeGreaterThan(SKIN_SCATTER[1])
    expect(SKIN_SCATTER[1]).toBeGreaterThan(SKIN_SCATTER[2])
  })
})
