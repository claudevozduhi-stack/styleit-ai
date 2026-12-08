// Тесты спада тени на полу: шейдер ShadowMaterial получает расстояние от центра пола и
// множитель плотности; без нужных строк (другая версия three.js) — понятная ошибка.
import { ShaderLib } from 'three'
import { describe, expect, it } from 'vitest'
import { SHADOW_FADE, fadeFloorShadow } from './floorShadowFade'
import { SHADOW, SHADOW_TYPE } from './studio'

describe('спад тени на полу', () => {
  it('встраивается в шейдер ShadowMaterial текущей версии three.js', () => {
    const shader = fadeFloorShadow({
      vertexShader: ShaderLib.shadow.vertexShader,
      fragmentShader: ShaderLib.shadow.fragmentShader,
    })
    expect(shader.vertexShader).toContain('vFloorXY = position.xy;')
    expect(shader.fragmentShader).toContain('varying vec2 vFloorXY;')
    expect(shader.fragmentShader).toContain(
      `smoothstep(${SHADOW_FADE.startM.toFixed(2)}, ${SHADOW_FADE.endM.toFixed(2)}`,
    )
  })

  it('без строки вывода цвета — ошибка, а не тихо сломанная тень', () => {
    expect(() =>
      fadeFloorShadow({
        vertexShader: '#include <common>\n#include <begin_vertex>',
        fragmentShader: '',
      }),
    ).toThrow(/three\.js/)
  })

  it('тень мягкая: VSM с размытием и малым смещением по нормали', () => {
    expect(SHADOW_TYPE).toBe('variance')
    expect(SHADOW.radius).toBeGreaterThan(4)
    expect(SHADOW.normalBias).toBeLessThan(0.01)
    expect(SHADOW_FADE.endM).toBeGreaterThan(SHADOW_FADE.startM)
  })
})
