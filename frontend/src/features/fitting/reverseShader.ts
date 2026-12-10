// Дополнение к шейдеру ткани (MeshPhysicalMaterial): обратная сторона треугольника
// рисуется как изнанка — бледнее и менее насыщенной по ткани, а свет на ней (и на подгибе)
// приглушён долей из атрибута cavity. Это несколько операций на пиксель, без текстур и
// проходов рендера, поэтому на телефоне скорость не меняется.
import type { ReverseLook } from './inside'

/** Часть шейдера, которую можно изменить в onBeforeCompile (подмножество типа three.js). */
export interface PatchableShader {
  vertexShader: string
  fragmentShader: string
  uniforms: Record<string, { value: unknown }>
}

/** Ключ программы: код дополнения у всех тканей один, отличаются только uniform. */
export const REVERSE_PROGRAM_KEY = 'garment-reverse-v2'

const VERTEX_DECLARATIONS = 'attribute vec2 cavity;\nvarying vec2 vCavity;\n'
const FRAGMENT_DECLARATIONS = 'varying vec2 vCavity;\nuniform vec2 reverseLook;\n'

/**
 * Косинус угла между нормалью и взглядом, ниже которого обратная сторона — настоящая
 * изнанка (взгляд внутрь трубы). Ближе к нулю — это мелкий залом на силуэте: рельеф
 * складок на миг разворачивает лицевую ткань к камере обратной стороной.
 */
export const FOLD_GRAZING_COS = 0.3

/**
 * Изнанка: подмес белого и потеря насыщенности, затем доля света стороны. Обратная сторона
 * почти по касательной к взгляду (foldShare → 1) — это лицевая ткань в заломе на краю
 * силуэта, а не вид внутрь вещи: она рисуется как лицо, иначе по контуру вещи бежит
 * тёмный «пунктир» из пикселей изнанки.
 */
const REVERSE_COLOR = `
float foldShare = gl_FrontFacing ? 0.0
  : 1.0 - smoothstep(0.0, ${FOLD_GRAZING_COS.toFixed(2)}, -dot(normalize(vNormal), normalize(vViewPosition)));
float sideLight = gl_FrontFacing ? vCavity.x : mix(vCavity.y, vCavity.x, foldShare);
if (!gl_FrontFacing) {
  float luma = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  float reverseShare = 1.0 - foldShare;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(luma), reverseLook.y * reverseShare);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), reverseLook.x * reverseShare);
}
diffuseColor.rgb *= sideLight;
`

/** Отблеск ворса внутри тоже слабее: туда меньше света. */
const REVERSE_SHEEN = `
#ifdef USE_SHEEN
material.sheenColor *= sideLight;
#endif
`

/** Вставляет код после включаемого фрагмента; без него шейдер three.js сменился — ошибка. */
export function insertAfter(source: string, include: string, code: string): string {
  if (!source.includes(include)) throw new Error(`В шейдере ткани нет ${include}`)
  return source.replace(include, `${include}\n${code}`)
}

/** Меняет шейдер ткани: изнанка и приглушённый свет внутри вещи. */
export function patchReverseSide(shader: PatchableShader, look: ReverseLook): void {
  shader.uniforms.reverseLook = { value: [look.lift, look.desaturate] }
  shader.vertexShader = insertAfter(
    insertAfter(shader.vertexShader, '#include <common>', VERTEX_DECLARATIONS),
    '#include <begin_vertex>',
    'vCavity = cavity;',
  )
  shader.fragmentShader = insertAfter(
    insertAfter(
      insertAfter(shader.fragmentShader, '#include <common>', FRAGMENT_DECLARATIONS),
      '#include <color_fragment>',
      REVERSE_COLOR,
    ),
    '#include <lights_physical_fragment>',
    REVERSE_SHEEN,
  )
}
