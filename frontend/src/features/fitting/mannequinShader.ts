// Дополнение к шейдеру манекена (MeshPhysicalMaterial): тонкая канавка разъёмного стыка.
// Атрибуты seamDistance и seamMask несут для трёх стыков (шея, плечо, запястье) расстояние
// до плоскости (см) и видимость (avatar/mannequinSeams.ts).
// Ширина линии считается через fwidth: канавка остаётся ровной и не тоньше пикселя
// на любом расстоянии камеры. Несколько операций на пиксель, без текстур.
import type { PatchableShader } from './reverseShader'

/** Ключ программы: код дополнения один, отличается только uniform. */
export const SEAM_PROGRAM_KEY = 'mannequin-seam-v2'

/** Половина ширины канавки (см) и ширина мягкой тени вокруг неё (см). */
export const SEAM_HALF_WIDTH_CM = 0.07
export const SEAM_SHADOW_CM = 0.45
/** Доля затемнения мягкой тени по краям канавки от затемнения её дна. */
const SHADOW_SHARE = 0.25

const VERTEX_DECLARATIONS = `attribute vec3 seamDistance;
attribute vec3 seamMask;
varying vec3 vSeamDistance;
varying vec3 vSeamMask;
`
const FRAGMENT_DECLARATIONS = `varying vec3 vSeamDistance;
varying vec3 vSeamMask;
uniform vec3 seamLook;
`

/**
 * Канавка: тёмная линия шириной не меньше пикселя и мягкая тень вокруг неё.
 * seamLook = (половина ширины, ширина тени, затемнение дна).
 */
const SEAM_COLOR = `
vec3 seamAbs = abs(vSeamDistance);
vec3 seamPixel = fwidth(vSeamDistance);
vec3 seamHalf = max(vec3(seamLook.x), seamPixel * 0.6);
vec3 seamLine = 1.0 - smoothstep(seamHalf - seamPixel, seamHalf + seamPixel, seamAbs);
vec3 seamShadow = 1.0 - smoothstep(vec3(0.0), vec3(seamLook.y), seamAbs);
vec3 seamDepth = clamp(vSeamMask, 0.0, 1.0) * max(seamLine, seamShadow * ${SHADOW_SHARE.toFixed(2)});
float seamDark = max(max(seamDepth.x, seamDepth.y), seamDepth.z);
diffuseColor.rgb *= 1.0 - seamLook.z * seamDark;
`

/** Вставляет код после включаемого фрагмента; без него шейдер three.js сменился — ошибка. */
function insertAfter(source: string, include: string, code: string): string {
  if (!source.includes(include)) throw new Error(`В шейдере манекена нет ${include}`)
  return source.replace(include, `${include}\n${code}`)
}

/** Меняет шейдер манекена: канавки стыков с затемнением darken (0..1). */
export function patchMannequinSeams(shader: PatchableShader, darken: number): void {
  shader.uniforms.seamLook = { value: [SEAM_HALF_WIDTH_CM, SEAM_SHADOW_CM, darken] }
  shader.vertexShader = insertAfter(
    insertAfter(shader.vertexShader, '#include <common>', VERTEX_DECLARATIONS),
    '#include <begin_vertex>',
    'vSeamDistance = seamDistance;\nvSeamMask = seamMask;',
  )
  shader.fragmentShader = insertAfter(
    insertAfter(shader.fragmentShader, '#include <common>', FRAGMENT_DECLARATIONS),
    '#include <color_fragment>',
    SEAM_COLOR,
  )
}
