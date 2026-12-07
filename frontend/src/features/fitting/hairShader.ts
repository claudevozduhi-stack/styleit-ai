// Шейдер волос: дополнение к MeshPhysicalMaterial без текстур. Цвет волос делится на
// тонкие пряди: шум постоянен вдоль направления пряди (атрибут tangent) и меняется поперёк,
// поэтому видны штрихи волос, а не ровная краска. Блик вдоль волос даёт анизотропия
// материала (anisotropy) по тому же направлению. Несколько операций на пиксель.
import type { PatchableShader } from './reverseShader'

/** Ключ программы: код дополнения у всех причёсок один. */
export const HAIR_PROGRAM_KEY = 'hair-strands-v1'

/** Сколько прядей на сантиметр поперёк волос и насколько они различаются по яркости. */
export const STRAND_DENSITY = 3.2
const STRAND_CONTRAST = 0.32

const VERTEX_DECLARATIONS = `varying vec3 vHairPosition;
varying vec3 vHairDirection;
`

const FRAGMENT_DECLARATIONS = `varying vec3 vHairPosition;
varying vec3 vHairDirection;
float hairHash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float hairNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hairHash(i), hairHash(i + vec3(1, 0, 0)), f.x),
        mix(hairHash(i + vec3(0, 1, 0)), hairHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hairHash(i + vec3(0, 0, 1)), hairHash(i + vec3(1, 0, 1)), f.x),
        mix(hairHash(i + vec3(0, 1, 1)), hairHash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
`

/**
 * Пряди: точка проецируется на плоскость поперёк волос, поэтому шум вдоль пряди почти не
 * меняется. Два масштаба: тонкие волоски и более широкие пряди.
 */
const HAIR_COLOR = `
vec3 hairDirection = normalize(vHairDirection);
vec3 hairAcross = vHairPosition - hairDirection * dot(vHairPosition, hairDirection);
float hairFine = hairNoise(hairAcross * ${STRAND_DENSITY.toFixed(1)});
float hairClump = hairNoise(hairAcross * 0.7 + 13.0);
diffuseColor.rgb *= 1.0 - ${STRAND_CONTRAST.toFixed(2)} * (0.6 * hairFine + 0.4 * hairClump) + 0.12;
`

/** Вставляет код после включаемого фрагмента; без него шейдер three.js сменился — ошибка. */
function insertAfter(source: string, include: string, code: string): string {
  if (!source.includes(include)) throw new Error(`В шейдере волос нет ${include}`)
  return source.replace(include, `${include}\n${code}`)
}

/** Меняет шейдер волос: пряди по направлению атрибута tangent. */
export function patchHairShader(shader: PatchableShader): void {
  shader.vertexShader = insertAfter(
    insertAfter(shader.vertexShader, '#include <common>', VERTEX_DECLARATIONS),
    '#include <begin_vertex>',
    'vHairPosition = position;\nvHairDirection = tangent.xyz;',
  )
  shader.fragmentShader = insertAfter(
    insertAfter(shader.fragmentShader, '#include <common>', FRAGMENT_DECLARATIONS),
    '#include <color_fragment>',
    HAIR_COLOR,
  )
}
