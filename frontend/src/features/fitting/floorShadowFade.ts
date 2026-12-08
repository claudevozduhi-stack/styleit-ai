// Тень фигуры на полу гаснет с расстоянием от стоп. Карта теней даёт ровный силуэт
// одинаковой плотности по всей длине; у настоящей тени от большого источника света дальний
// край светлее и размытее. Поэтому плотность тени на плоскости пола умножается на плавный
// спад от центра (где стоит фигура) к краю. Чистые функции без three.js: правят только
// исходный код шейдера ShadowMaterial.

/** Где спад начинается и где тень исчезает совсем: расстояние от центра пола, м. */
export const SHADOW_FADE = { startM: 0.3, endM: 1.25 } as const

/** Исходный код шейдеров, которые three.js передаёт в onBeforeCompile. */
export interface ShaderSource {
  vertexShader: string
  fragmentShader: string
}

/** Строка, которой ShadowMaterial пишет цвет: плотность тени — opacity × маска. */
const SHADOW_OUTPUT = 'gl_FragColor = vec4( color, opacity * ( 1.0 - getShadowMask() ) );'

/** Заменяет ровно одно вхождение; если кода нет (другая версия three.js) — ошибка. */
function replaceOnce(source: string, search: string, replacement: string): string {
  if (!source.includes(search)) {
    throw new Error(`В шейдере тени нет фрагмента «${search}»: сменилась версия three.js`)
  }
  return source.replace(search, replacement)
}

/**
 * Шейдер тени пола со спадом плотности. Плоскость пола — круг в плоскости XY своей
 * геометрии (повёрнут на −90° вокруг X), центр — под фигурой, поэтому расстояние берётся
 * прямо из координат вершины.
 */
export function fadeFloorShadow(shader: ShaderSource): ShaderSource {
  const vertexShader = replaceOnce(
    replaceOnce(
      shader.vertexShader,
      '#include <common>',
      '#include <common>\nvarying vec2 vFloorXY;',
    ),
    '#include <begin_vertex>',
    '#include <begin_vertex>\nvFloorXY = position.xy;',
  )
  const fade = `(1.0 - smoothstep(${SHADOW_FADE.startM.toFixed(2)}, ${SHADOW_FADE.endM.toFixed(2)}, length(vFloorXY)))`
  const fragmentShader = replaceOnce(
    replaceOnce(
      shader.fragmentShader,
      '#include <common>',
      '#include <common>\nvarying vec2 vFloorXY;',
    ),
    SHADOW_OUTPUT,
    `gl_FragColor = vec4( color, opacity * ( 1.0 - getShadowMask() ) * ${fade} );`,
  )
  return { vertexShader, fragmentShader }
}
