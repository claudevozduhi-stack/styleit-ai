// Тесты дополнения шейдера манекена и вариантов отделки.
import { describe, expect, it } from 'vitest'
import { MANNEQUIN_FINISHES, MANNEQUIN_FINISH_ORDER, isMannequinFinish } from './mannequinFinish'
import { SEAM_HALF_WIDTH_CM, patchMannequinSeams } from './mannequinShader'

const shader = () => ({
  vertexShader: '#include <common>\nvoid main() {\n#include <begin_vertex>\n}',
  fragmentShader: '#include <common>\nvoid main() {\n#include <color_fragment>\n}',
  uniforms: {},
})

describe('шейдер стыков манекена', () => {
  it('передаёт атрибуты стыков и затемняет цвет после color_fragment', () => {
    const patched = shader()
    patchMannequinSeams(patched, 0.5)
    expect(patched.vertexShader).toContain('attribute vec3 seamDistance;')
    expect(patched.vertexShader).toContain('vSeamMask = seamMask;')
    expect(patched.fragmentShader.indexOf('seamDark')).toBeGreaterThan(
      patched.fragmentShader.indexOf('#include <color_fragment>'),
    )
    expect(patched.uniforms).toEqual({ seamLook: { value: [SEAM_HALF_WIDTH_CM, 0.45, 0.5] } })
  })

  it('без нужного фрагмента в шейдере three.js — ошибка', () => {
    expect(() =>
      patchMannequinSeams({ vertexShader: '', fragmentShader: '', uniforms: {} }, 0.5),
    ).toThrow()
  })
})

describe('отделка манекена', () => {
  it('у каждого варианта корректный цвет и подпись', () => {
    for (const finish of MANNEQUIN_FINISH_ORDER) {
      expect(MANNEQUIN_FINISHES[finish].hex).toMatch(/^#[0-9a-f]{6}$/)
      expect(MANNEQUIN_FINISHES[finish].label.length).toBeGreaterThan(0)
    }
  })

  it('распознаёт только известные варианты', () => {
    expect(isMannequinFinish('graphite')).toBe(true)
    expect(isMannequinFinish('gold')).toBe(false)
    expect(isMannequinFinish(1)).toBe(false)
  })
})
