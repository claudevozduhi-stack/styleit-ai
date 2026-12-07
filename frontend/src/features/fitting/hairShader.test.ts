// Тесты шейдера волос: пряди считаются по направлению tangent и красят цвет волос.
import { ShaderLib } from 'three'
import { describe, expect, it } from 'vitest'
import { patchHairShader } from './hairShader'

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
