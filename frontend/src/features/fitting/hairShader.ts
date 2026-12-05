// Шейдер волос: дополнение к MeshPhysicalMaterial без текстур.
// - Пряди: шум, вытянутый вдоль направления пряди (атрибут tangent), даёт тонкие светлые и
//   тёмные волоски и более крупные пряди.
// - Неровный край: у линии роста и у кончиков (атрибут hairEdge — расстояние до края в см)
//   пиксели отбрасываются по шуму поперёк прядей — край выходит прядками, а не ровной
//   линией по треугольникам.
// - Блик вытянут поперёк прядей анизотропией материала (направление — tangent).
// - Внутренняя сторона прядей темнее и без блика (атрибут hairShade).
// - Шершавость меняется по прядям: блик дробится на пряди.
// Несколько операций на пиксель, без текстур и проходов рендера: на телефоне скорость прежняя.
import type { PatchableShader } from './reverseShader'

/** Ключ программы: код дополнения один у всех причёсок. */
export const HAIR_PROGRAM_KEY = 'human-hair-v1'

/** Ширина неровного края (см): насколько глубоко прядки «выгрызают» край волос. */
export const HAIR_EDGE_RAGGED_CM = 0.6

const VERTEX_DECLARATIONS = `attribute float hairEdge;
attribute float hairShade;
varying float vHairEdge;
varying float vHairShade;
varying vec3 vHairPosition;
varying vec3 vHairFlow;
varying vec3 vHairNormal;
`

const VERTEX_ASSIGN = `vHairEdge = hairEdge;
vHairShade = hairShade;
vHairPosition = position;
vHairFlow = tangent.xyz;
vHairNormal = normal;`

const FRAGMENT_DECLARATIONS = `varying float vHairEdge;
varying float vHairShade;
varying vec3 vHairPosition;
varying vec3 vHairFlow;
varying vec3 vHairNormal;
float hairHash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
// Гладкий шум значений 0..1 по трём координатам.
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
 * Цвет и край: координата поперёк прядей (across) и вдоль (along) по направлению пряди;
 * волоски — частый шум поперёк, медленный вдоль; кончики и линия роста — прядками.
 */
const HAIR_COLOR = `
vec3 hairFlow = normalize(vHairFlow);
vec3 hairAcrossAxis = normalize(cross(normalize(vHairNormal), hairFlow));
float hairAcross = dot(vHairPosition, hairAcrossAxis);
float hairAlong = dot(vHairPosition, hairFlow);
float hairClump = hairNoise(vec3(hairAcross * 0.8, hairAlong * 0.05, 7.0));
float hairTuft = hairNoise(vec3(hairAcross * 4.0, hairAlong * 0.1, 3.0));
// Пиксели ближе к краю, чем порог по шуму прядей, отбрасываются. Полупрозрачность здесь не
// годится: холст прозрачный, и через неё просвечивал бы светлый фон страницы.
float hairCut = (0.8 * hairClump + 0.2 * hairTuft) * ${HAIR_EDGE_RAGGED_CM.toFixed(2)};
if (vHairEdge < hairCut) discard;
float hairFine = hairNoise(vec3(hairAcross * 5.0, hairAlong * 0.2, 1.0));
float hairStrands = 0.55 * hairFine + 0.3 * hairTuft + 0.15 * hairClump;
diffuseColor.rgb *= (0.55 + 0.9 * hairStrands) * vHairShade;
`

/** Шершавость по прядям: блик рассыпается на отдельные пряди, а не лежит ровным пятном. */
const HAIR_ROUGHNESS = `
roughnessFactor = clamp(roughnessFactor + 0.35 * (0.5 - hairStrands), 0.2, 1.0);
// У самого края волосы редкие и матовые: без светлых искр по линии роста и кончикам.
roughnessFactor = mix(1.0, roughnessFactor, smoothstep(0.0, 1.5, vHairEdge));
`

/** Внутри причёски и у самого края блик гаснет (доля света hairShade, край hairEdge). */
const HAIR_SPECULAR = `
float hairGloss = vHairShade * vHairShade * smoothstep(0.0, 1.5, vHairEdge);
material.specularColor *= hairGloss;
material.specularF90 *= hairGloss;
`

/** Вставляет код после включаемого фрагмента; без него шейдер three.js сменился — ошибка. */
function insertAfter(source: string, include: string, code: string): string {
  if (!source.includes(include)) throw new Error(`В шейдере волос нет ${include}`)
  return source.replace(include, `${include}\n${code}`)
}

/** Вставляет код перед включаемым фрагментом. */
function insertBefore(source: string, include: string, code: string): string {
  if (!source.includes(include)) throw new Error(`В шейдере волос нет ${include}`)
  return source.replace(include, `${code}\n${include}`)
}

/** Меняет шейдер причёски: пряди, неровный край. */
export function patchHairShader(shader: PatchableShader): void {
  shader.vertexShader = insertAfter(
    insertAfter(shader.vertexShader, '#include <common>', VERTEX_DECLARATIONS),
    '#include <begin_vertex>',
    VERTEX_ASSIGN,
  )
  const fragment = insertBefore(
    insertAfter(shader.fragmentShader, '#include <common>', FRAGMENT_DECLARATIONS),
    '#include <color_fragment>',
    HAIR_COLOR,
  )
  shader.fragmentShader = insertAfter(
    insertAfter(fragment, '#include <roughnessmap_fragment>', HAIR_ROUGHNESS),
    '#include <lights_physical_fragment>',
    HAIR_SPECULAR,
  )
}
