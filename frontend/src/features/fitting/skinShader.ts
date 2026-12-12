// Шейдер кожи 3D-человека: дополнение к MeshPhysicalMaterial без текстур.
// - Подповерхностное рассеяние (дешёвое приближение): свет «заворачивает» за линию
//   светотени и окрашивается в красный, как у настоящей кожи, а не обрывается, как у пластика.
// - Неровный тон: два слоя шума по координатам тела дают мягкие пятна и мелкую
//   неоднородность цвета; кончики пальцев и выпуклые места (уши, скулы) розовее — по
//   атрибуту skinRegion (avatar/humanMesh.ts). Лицо у манекена гладкое, без губ, бровей и
//   ресниц (avatar/faceSmoothing.ts), поэтому доля губ в атрибуте шейдером не используется.
// - Бельё: по расстоянию до его края (тот же атрибут) кожа становится матовым трикотажем
//   с резинкой по краю; край чёткий, потому что расстояние линейно между вершинами.
// - Блеск: кожа матовая, с лёгкой неоднородностью шершавости.
// Несколько операций на пиксель, без текстур и проходов рендера: на телефоне скорость прежняя.
import { ShaderChunk } from 'three'
import type { PatchableShader } from './reverseShader'

/** Ключ программы: код дополнения один, отличаются только uniform. */
export const SKIN_PROGRAM_KEY = 'human-skin-v2'

type Vec3 = [number, number, number]

/** Параметры кожи для шейдера: цвет белья — линейный RGB 0..1. */
export interface SkinShaderLook {
  underwear: Vec3
}

/**
 * Насколько свет заходит за линию светотени по каналам RGB: красный рассеивается в коже
 * глубже всего, синий почти не рассеивается.
 */
export const SKIN_SCATTER: readonly [number, number, number] = [0.7, 0.28, 0.14]
/** Ширина «заворота» света (доля полусферы). */
const SKIN_WRAP = 0.55

const VERTEX_DECLARATIONS = `attribute vec4 skinRegion;
varying vec4 vSkinRegion;
varying vec3 vSkinPosition;
`

const FRAGMENT_DECLARATIONS = `varying vec4 vSkinRegion;
varying vec3 vSkinPosition;
uniform vec3 skinUnderwear;
// Доля белья в пикселе: чёткий край по расстоянию (см) с шириной в пиксель.
float skinUnderwearShare() {
  float edgeCm = vSkinRegion.w;
  float pixel = max(fwidth(edgeCm), 0.02);
  return smoothstep(-pixel, pixel, edgeCm);
}
float skinHash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
// Гладкий шум значений 0..1 по трём координатам.
float skinNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(skinHash(i), skinHash(i + vec3(1, 0, 0)), f.x),
        mix(skinHash(i + vec3(0, 1, 0)), skinHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(skinHash(i + vec3(0, 0, 1)), skinHash(i + vec3(1, 0, 1)), f.x),
        mix(skinHash(i + vec3(0, 1, 1)), skinHash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
// Рассеянный свет кожи: обычный Ламберт плюс «заворот» за светотень с красным оттенком.
vec3 skinIrradiance(vec3 lightDirection, vec3 lightColor, vec3 normal) {
  float facing = dot(normal, lightDirection);
  float lambert = saturate(facing);
  float wrapped = saturate((facing + ${SKIN_WRAP.toFixed(2)}) / ${(1 + SKIN_WRAP).toFixed(2)});
  vec3 scatter = vec3(${SKIN_SCATTER.map((value) => value.toFixed(2)).join(', ')});
  return (lambert + scatter * (wrapped - lambert)) * lightColor;
}
`

/**
 * Цвет кожи до умножения на затенение впадин (цвет вершин): пятна тона, розовые выпуклости
 * и кончики пальцев, бельё.
 */
const SKIN_COLOR = `
float skinBlotch = skinNoise(vSkinPosition * 0.12) - 0.5;
float skinFine = skinNoise(vSkinPosition * 1.7) - 0.5;
vec3 skinBase = diffuseColor.rgb * (1.0 + 0.1 * skinBlotch + 0.05 * skinFine);
float skinFlush = clamp(vSkinRegion.z * 0.7 + vSkinRegion.y * 0.6 + max(skinBlotch, 0.0) * 0.5, 0.0, 1.0);
skinBase = mix(skinBase, skinBase * vec3(1.07, 0.9, 0.88), skinFlush);
// Бельё: трикотаж с мелкой фактурой и чуть более тёмной резинкой у края (1 см).
float skinCloth = skinUnderwearShare();
float skinKnit = skinNoise(vSkinPosition * vec3(4.0, 14.0, 4.0)) - 0.5;
float skinBand = 1.0 - smoothstep(0.8, 1.2, vSkinRegion.w);
vec3 skinFabric = skinUnderwear * (1.0 + 0.08 * skinKnit) * (1.0 - 0.18 * skinBand);
diffuseColor.rgb = mix(skinBase, skinFabric, skinCloth);
`

/** Шершавость: лёгкая неоднородность по всей коже, бельё матовое. */
const SKIN_ROUGHNESS = `
roughnessFactor = clamp(roughnessFactor + 0.06 * (skinNoise(vSkinPosition * 0.9) - 0.5), 0.0, 1.0);
roughnessFactor = mix(roughnessFactor, 0.9, skinUnderwearShare());
`

/** Строка расчёта рассеянного прямого света в шейдере three.js. */
const DIRECT_DIFFUSE =
  'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );'
const SKIN_DIRECT_DIFFUSE =
  'reflectedLight.directDiffuse += skinIrradiance( directLight.direction, directLight.color, geometryNormal ) * BRDF_Lambert( material.diffuseColor );'

/** Вставляет код после включаемого фрагмента; без него шейдер three.js сменился — ошибка. */
function insertAfter(source: string, include: string, code: string): string {
  if (!source.includes(include)) throw new Error(`В шейдере кожи нет ${include}`)
  return source.replace(include, `${include}\n${code}`)
}

/** Вставляет код перед включаемым фрагментом. */
function insertBefore(source: string, include: string, code: string): string {
  if (!source.includes(include)) throw new Error(`В шейдере кожи нет ${include}`)
  return source.replace(include, `${code}\n${include}`)
}

/** Освещение кожи: развёрнутый фрагмент three.js с заменой рассеянного прямого света. */
function skinLightingChunk(): string {
  const chunk = ShaderChunk.lights_physical_pars_fragment
  if (!chunk.includes(DIRECT_DIFFUSE)) throw new Error('Шейдер освещения three.js изменился')
  return chunk.replace(DIRECT_DIFFUSE, SKIN_DIRECT_DIFFUSE)
}

/** Меняет шейдер тела: кожа с рассеянием, неровным тоном и бельём. */
export function patchSkinShader(shader: PatchableShader, look: SkinShaderLook): void {
  shader.uniforms.skinUnderwear = { value: look.underwear }
  shader.vertexShader = insertAfter(
    insertAfter(shader.vertexShader, '#include <common>', VERTEX_DECLARATIONS),
    '#include <begin_vertex>',
    'vSkinRegion = skinRegion;\nvSkinPosition = position;',
  )
  let fragment = insertAfter(shader.fragmentShader, '#include <common>', FRAGMENT_DECLARATIONS)
  fragment = insertBefore(fragment, '#include <color_fragment>', SKIN_COLOR)
  fragment = insertAfter(fragment, '#include <roughnessmap_fragment>', SKIN_ROUGHNESS)
  const lighting = '#include <lights_physical_pars_fragment>'
  if (!fragment.includes(lighting)) throw new Error(`В шейдере кожи нет ${lighting}`)
  shader.fragmentShader = fragment.replace(lighting, skinLightingChunk())
}
