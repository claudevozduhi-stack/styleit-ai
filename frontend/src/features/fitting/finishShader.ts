// Шейдерная часть отделки ткани (fabricFinish.ts).
// Прозрачность: доля света через один слой ткани; краска принта непрозрачна, поэтому
// цветы на тюле видны плотными. Жатая ткань: неровные продольные заломы рельефом нормали
// по развёртке в сантиметрах (без текстур) и чуть темнее в их ложбинах. Мельче пикселя
// заломы плавно гаснут: без ряби издалека и на телефоне.
import type { FabricFinish } from './fabricFinish'
import { addFabricCoordinates } from './patternShader'
import { insertAfter, type PatchableShader } from './reverseShader'

/** Заломы жатой ткани: ширина крупных и мелких, см, их длина и глубина, см. */
export const CRINKLE_WIDTH_CM = 1.25
const CRINKLE_FINE_WIDTH_CM = 0.625
const CRINKLE_LENGTH_CM = 9
const CRINKLE_DEPTH_CM = 0.09
/** Насколько темнее ложбина залома. */
const CRINKLE_SHADE = 0.14

/** Шум по ячейкам и высота заломов, см. Ширины по u делят 10 см нацело (шов развёртки). */
const CRINKLE_HELPERS = `
float finishHash(vec2 cell) {
  return fract(sin(dot(cell, vec2(269.5, 183.3))) * 43758.5453);
}
float finishNoise(vec2 point) {
  vec2 cell = floor(point);
  vec2 local = fract(point);
  vec2 blend = local * local * (3.0 - 2.0 * local);
  float a = finishHash(cell);
  float b = finishHash(cell + vec2(1.0, 0.0));
  float c = finishHash(cell + vec2(0.0, 1.0));
  float d = finishHash(cell + vec2(1.0, 1.0));
  return mix(mix(a, b, blend.x), mix(c, d, blend.x), blend.y);
}
float crinkleHeight(vec2 cm) {
  // Заломы чуть виляют: сдвиг по окружности медленно меняется с высотой.
  float wander = (finishNoise(vec2(cm.x / 5.0, cm.y / 14.0)) - 0.5) * 1.6;
  vec2 coarse = vec2((cm.x + wander) / ${CRINKLE_WIDTH_CM.toFixed(3)}, cm.y / ${CRINKLE_LENGTH_CM.toFixed(1)});
  vec2 fine = vec2((cm.x + wander) / ${CRINKLE_FINE_WIDTH_CM.toFixed(3)}, cm.y / ${(CRINKLE_LENGTH_CM * 0.6).toFixed(1)});
  return finishNoise(coarse) * 0.7 + finishNoise(fine + 17.0) * 0.3;
}
`

/**
 * Рельеф заломов: градиент высоты по поверхности (метод Миккельсена через производные по
 * экрану) в единицах вида. Высота в сантиметрах переводится в метры сцены (unitScale).
 */
const CRINKLE_NORMAL = `
{
  float fade = clamp(1.0 - fwidth(vPatternCm.x) * 2.5 / ${CRINKLE_FINE_WIDTH_CM.toFixed(3)}, 0.0, 1.0);
  float coarseFade = clamp(1.0 - fwidth(vPatternCm.x) * 2.5 / ${CRINKLE_WIDTH_CM.toFixed(3)}, 0.0, 1.0);
  float crinkle = crinkleHeight(vPatternCm);
  float height = crinkle * ${CRINKLE_DEPTH_CM.toFixed(3)} * crinkleUnit * mix(coarseFade, 1.0, fade);
  vec3 position = -vViewPosition;
  vec3 sigmaX = dFdx(position);
  vec3 sigmaY = dFdy(position);
  vec3 r1 = cross(sigmaY, normal);
  vec3 r2 = cross(normal, sigmaX);
  float determinant = dot(sigmaX, r1);
  vec3 gradient = (dFdx(height) * r1 + dFdy(height) * r2) * sign(determinant)
    / max(abs(determinant), 1e-12);
  normal = normalize(normal - gradient);
  diffuseColor.rgb *= 1.0 - ${CRINKLE_SHADE.toFixed(2)} * (1.0 - crinkle) * coarseFade;
}
`

/**
 * Добавляет отделку в шейдер ткани. Вызывается после patchReverseSide и до
 * patchFabricPattern: код прозрачности стоит сразу за цветом вершин, и рисунок, вставленный
 * позже, выполняется раньше — его доля краски patternInk уже посчитана (hasPattern).
 */
export function patchFabricFinish(
  shader: PatchableShader,
  finish: FabricFinish,
  hasPattern: boolean,
  unitScale: number,
): void {
  if (finish.sheerOpacity !== null) {
    shader.uniforms.sheerOpacity = { value: finish.sheerOpacity }
    shader.fragmentShader = insertAfter(
      insertAfter(shader.fragmentShader, '#include <common>', 'uniform float sheerOpacity;'),
      '#include <color_fragment>',
      `diffuseColor.a *= mix(sheerOpacity, 1.0, ${hasPattern ? 'patternInk' : '0.0'});`,
    )
  }
  if (!finish.crinkle) return
  shader.uniforms.crinkleUnit = { value: unitScale }
  addFabricCoordinates(shader)
  shader.fragmentShader = insertAfter(
    insertAfter(
      shader.fragmentShader,
      'varying vec2 vPatternCm;',
      `uniform float crinkleUnit;\n${CRINKLE_HELPERS}`,
    ),
    '#include <normal_fragment_maps>',
    CRINKLE_NORMAL,
  )
}
