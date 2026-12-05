// Шейдер кожи 3D-человека: дополнение к MeshPhysicalMaterial без текстур.
// - Подповерхностное рассеяние (дешёвое приближение): свет «заворачивает» за линию
//   светотени и окрашивается в красный, как у настоящей кожи, а не обрывается, как у пластика.
// - Неровный тон: два слоя шума по координатам тела дают мягкие пятна и мелкую
//   неоднородность цвета; губы, кончики пальцев и выпуклые места (нос, уши, скулы)
//   окрашиваются по атрибуту skinRegion (avatar/humanMesh.ts).
// - Бельё: по расстоянию до его края (тот же атрибут) кожа становится матовым трикотажем
//   с резинкой по краю; край чёткий, потому что расстояние линейно между вершинами.
// - Ресницы: тёмная кромка век по расстоянию от глазного яблока.
// - Брови: дуга над каждым глазом считается для каждого пикселя от центра глаза, поэтому
//   край брови чёткий даже там, где у сетки редкие вершины.
// - Блеск: кожа матовая, губы и нос чуть глаже, брови — самые шершавые.
// Несколько операций на пиксель, без текстур и проходов рендера: на телефоне скорость прежняя.
import { ShaderChunk } from 'three'
import type { PatchableShader } from './reverseShader'

/** Ключ программы: код дополнения один, отличаются только uniform. */
export const SKIN_PROGRAM_KEY = 'human-skin-v1'

type Vec3 = [number, number, number]

/** Параметры кожи для шейдера: цвета — линейные RGB 0..1, глаза — центры в см. */
export interface SkinShaderLook {
  lips: Vec3
  brows: Vec3
  /** Цвет белья. */
  underwear: Vec3
  /** Центры глаз и радиус глазного яблока (см); нет глаз — нет и бровей. */
  eyes: { left: Vec3; right: Vec3; radius: number } | null
}

/**
 * Бровь взрослого лица относительно центра глаза (см, при радиусе глаза BROW_EYE_RADIUS_CM,
 * для других лиц масштабируется): высота середины, подъём дуги, начало у переносицы и конец
 * у виска по горизонтали, полутолщина у переносицы и у виска, мягкость края.
 */
const BROW = {
  eyeRadius: 1.45,
  rise: 1.9,
  arch: 0.35,
  inner: -1.5,
  outer: 2.3,
  halfInner: 0.42,
  halfOuter: 0.2,
  soft: 0.18,
} as const

/**
 * Насколько свет заходит за линию светотени по каналам RGB: красный рассеивается в коже
 * глубже всего, синий почти не рассеивается.
 */
export const SKIN_SCATTER: readonly [number, number, number] = [0.6, 0.24, 0.13]
/** Ширина «заворота» света (доля полусферы). */
const SKIN_WRAP = 0.5

const VERTEX_DECLARATIONS = `attribute vec4 skinRegion;
varying vec4 vSkinRegion;
varying vec3 vSkinPosition;
`

/** Число с точкой для GLSL. */
function glsl(value: number): string {
  return Number.isInteger(value) ? value.toFixed(1) : String(value)
}

const FRAGMENT_DECLARATIONS = `varying vec4 vSkinRegion;
varying vec3 vSkinPosition;
uniform vec3 skinLips;
uniform vec3 skinBrows;
uniform vec3 skinEyeLeft;
uniform vec3 skinEyeRight;
uniform float skinBrowScale;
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
// Доля брови в точке: дуга над ближайшим глазом, толще у переносицы, только спереди лица.
float skinBrow(vec3 p) {
  if (skinBrowScale <= 0.0) return 0.0;
  vec3 eye = p.x * skinEyeLeft.x > 0.0 ? skinEyeLeft : skinEyeRight;
  if (p.z < eye.z) return 0.0;
  vec3 local = (p - eye) / skinBrowScale;
  float outward = abs(p.x) / skinBrowScale - abs(eye.x) / skinBrowScale;
  float span = (outward - (${glsl(BROW.inner)})) / ${glsl(BROW.outer - BROW.inner)};
  if (span < 0.0 || span > 1.0) return 0.0;
  float bend = 2.0 * span - 0.6;
  float middle = ${glsl(BROW.rise)} + ${glsl(BROW.arch)} * (1.0 - bend * bend);
  float halfWidth = mix(${glsl(BROW.halfInner)}, ${glsl(BROW.halfOuter)}, span);
  float across = 1.0 - smoothstep(halfWidth - ${glsl(BROW.soft)}, halfWidth + ${glsl(BROW.soft)}, abs(local.y - middle));
  float along = smoothstep(0.0, 0.12, span) * (1.0 - smoothstep(0.8, 1.0, span));
  return across * along;
}
// Ресницы: тёмная кромка века там, где кожа касается глазного яблока, гуще сверху.
float skinLashes(vec3 p) {
  if (skinBrowScale <= 0.0) return 0.0;
  vec3 eye = p.x * skinEyeLeft.x > 0.0 ? skinEyeLeft : skinEyeRight;
  float radius = skinBrowScale * ${glsl(BROW.eyeRadius)};
  vec3 local = p - eye;
  float rim = 1.0 - smoothstep(radius + 0.25, radius + 0.6, length(local));
  float front = smoothstep(0.45 * radius, 0.7 * radius, local.z);
  float upper = smoothstep(-0.1 * radius, 0.25 * radius, local.y);
  return rim * front * mix(0.25, 1.0, upper);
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
 * и кончики пальцев, губы и брови. Брови — с короткими «волосками» из мелкого шума.
 */
const SKIN_COLOR = `
float skinBlotch = skinNoise(vSkinPosition * 0.12) - 0.5;
float skinFine = skinNoise(vSkinPosition * 1.7) - 0.5;
vec3 skinBase = diffuseColor.rgb * (1.0 + 0.1 * skinBlotch + 0.05 * skinFine);
float skinFlush = clamp(vSkinRegion.z * 0.7 + vSkinRegion.y * 0.6 + max(skinBlotch, 0.0) * 0.5, 0.0, 1.0);
skinBase = mix(skinBase, skinBase * vec3(1.07, 0.9, 0.88), skinFlush);
float skinLipShare = smoothstep(0.6, 0.95, vSkinRegion.x);
skinBase = mix(skinBase, skinLips * (1.0 + 0.08 * skinFine), skinLipShare);
// Волоски: шум, вытянутый вдоль брови (по горизонтали), даёт штрихи, а не ровную краску.
float skinHair = skinNoise(vSkinPosition * vec3(2.0, 6.0, 2.0));
float skinBrowShare = skinBrow(vSkinPosition) * (0.65 + 0.35 * skinHair);
skinBase = mix(skinBase, skinBrows, skinBrowShare);
skinBase = mix(skinBase, skinBrows * 0.6, 0.85 * skinLashes(vSkinPosition));
// Бельё: трикотаж с мелкой фактурой и чуть более тёмной резинкой у края (1 см).
float skinCloth = skinUnderwearShare();
float skinKnit = skinNoise(vSkinPosition * vec3(4.0, 14.0, 4.0)) - 0.5;
float skinBand = 1.0 - smoothstep(0.8, 1.2, vSkinRegion.w);
vec3 skinFabric = skinUnderwear * (1.0 + 0.08 * skinKnit) * (1.0 - 0.18 * skinBand);
diffuseColor.rgb = mix(skinBase, skinFabric, skinCloth);
`

/** Шершавость: губы глаже, брови шершавее, лёгкая неоднородность по всей коже. */
const SKIN_ROUGHNESS = `
roughnessFactor = clamp(roughnessFactor + 0.06 * (skinNoise(vSkinPosition * 0.9) - 0.5), 0.0, 1.0);
roughnessFactor = mix(roughnessFactor, 0.5, smoothstep(0.6, 0.95, vSkinRegion.x));
roughnessFactor = mix(roughnessFactor, 0.85, skinBrow(vSkinPosition));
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

/** Меняет шейдер тела: кожа с рассеянием, неровным тоном, губами и бровями. */
export function patchSkinShader(shader: PatchableShader, look: SkinShaderLook): void {
  shader.uniforms.skinLips = { value: look.lips }
  shader.uniforms.skinBrows = { value: look.brows }
  shader.uniforms.skinUnderwear = { value: look.underwear }
  shader.uniforms.skinEyeLeft = { value: look.eyes?.left ?? [0, 0, 0] }
  shader.uniforms.skinEyeRight = { value: look.eyes?.right ?? [0, 0, 0] }
  // Масштаб бровей по размеру глаза; 0 — бровей нет (процедурная фигура без лица).
  shader.uniforms.skinBrowScale = { value: look.eyes ? look.eyes.radius / BROW.eyeRadius : 0 }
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
