// Шейдерная часть рисунка ткани. Рисунок считается по развёртке в сантиметрах (u — по
// окружности детали, v — по высоте), поэтому он идёт по складкам и провисанию ткани.
// Края полос сглаживаются по размеру пикселя (fwidth), а мельче пикселя рисунок плавно
// переходит в средний цвет: без ряби и муара издалека и на телефоне.
import { TEXTURE_UNIT_CM } from '../avatar/loftGrid'
import type { FabricPattern, PatternKind } from './fabricPattern'
import { insertAfter, type PatchableShader } from './reverseShader'

/**
 * Шаги рисунков, см. По окружности развёртка замыкается на целом числе единиц (10 см),
 * поэтому шаги по u делят 10 см нацело: рисунок смыкается на боковом шве без разрыва.
 */
export const PATTERN_STEP_CM: Record<PatternKind, number> = {
  stripes: 1.6,
  check: 5,
  houndstooth: 2.5,
  dots: 2,
  rib: 0.5,
  cable: 5,
  floral: 2.5,
  openwork: 5,
}

/** Общие функции: полоса с мягким краем и затухание рисунка мельче пикселя. */
const HELPERS = `
uniform vec3 patternInkA;
uniform vec3 patternInkB;
float patternFade(float coordinate, float step) {
  return clamp(1.0 - fwidth(coordinate) * 2.5 / step, 0.0, 1.0);
}
float patternBand(float coordinate, float step, float width) {
  float distanceCm = abs(fract(coordinate / step) - 0.5) * step;
  float soft = fwidth(coordinate) * 0.75 + 1e-4;
  float band = 1.0 - smoothstep(width * 0.5 - soft, width * 0.5 + soft, distanceCm);
  return mix(width / step, band, patternFade(coordinate, step));
}
float patternDisc(vec2 offset, float radius, float step) {
  // Размер пикселя — по непрерывной развёртке: у offset разрывы на границах ячеек.
  float soft = fwidth(vPatternCm.x) * 0.75 + 1e-4;
  float disc = 1.0 - smoothstep(radius - soft, radius + soft, length(offset));
  float area = 3.14159 * radius * radius / (step * step);
  return mix(area, disc, patternFade(vPatternCm.x, step));
}
float patternHash(vec2 cell) {
  return fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
}
`

/** Шаг рисунка как число GLSL. */
const step = (kind: PatternKind) => PATTERN_STEP_CM[kind].toFixed(2)

/**
 * Код каждого рисунка: множитель paint цвета ткани и доля patternInk, закрытая краской
 * (у прозрачного тюля краска принта непрозрачна, см. finishShader.ts).
 */
const BODIES: Record<PatternKind, string> = {
  // Горизонтальные полосы 0,6 см.
  stripes: `
float stripe = patternBand(vPatternCm.y, ${step('stripes')}, 0.6);
paint = mix(vec3(1.0), patternInkA, stripe);
patternInk = stripe;
`,
  // Клетка: широкие тёмные полосы в обе стороны (на пересечении темнее) и тонкие
  // светлые нити посередине между ними, как у фланели.
  check: `
float acrossBand = patternBand(vPatternCm.x, ${step('check')}, 2.0);
float alongBand = patternBand(vPatternCm.y, ${step('check')}, 2.0);
paint = mix(vec3(1.0), patternInkA, 0.6 * acrossBand) * mix(vec3(1.0), patternInkA, 0.6 * alongBand);
float halfStep = ${step('check')} * 0.5;
float thread = max(
  patternBand(vPatternCm.x + halfStep, ${step('check')}, 0.25),
  patternBand(vPatternCm.y + halfStep, ${step('check')}, 0.25)
);
paint = mix(paint, patternInkB, thread * 0.45);
patternInk = max(acrossBand, alongBand);
`,
  // «Гусиная лапка»: в ячейке тёмная четверть, к ней по диагонали примыкают треугольники
  // двух соседних четвертей, а за диагональю — узкий «зубец»; светлая четверть пустая.
  houndstooth: `
float cellStep = ${step('houndstooth')};
vec2 cellPoint = fract(vPatternCm / cellStep);
bool left = cellPoint.x < 0.5;
bool low = cellPoint.y < 0.5;
float diagonal = cellPoint.x + cellPoint.y;
float tooth = step(1.08, diagonal) * (1.0 - step(1.2, diagonal));
float dark = (left && low) ? 1.0 : (left != low ? max(1.0 - step(1.0, diagonal), tooth) : 0.0);
patternInk = mix(0.5, dark, patternFade(vPatternCm.x, cellStep * 0.5));
paint = mix(vec3(1.0), patternInkA, patternInk);
`,
  // Горошек 0,8 см, ряды сдвинуты на полшага (шахматный порядок).
  dots: `
float cellStep = ${step('dots')};
float row = floor(vPatternCm.y / cellStep);
vec2 cellPoint = vec2(vPatternCm.x + mod(row, 2.0) * cellStep * 0.5, vPatternCm.y);
vec2 offset = mod(cellPoint, cellStep) - cellStep * 0.5;
patternInk = patternDisc(offset, 0.4, cellStep);
paint = mix(vec3(1.0), patternInkA, patternInk);
`,
  // Рубчик: продольные рёбрышки трикотажа, впадины между ними чуть темнее.
  rib: `
float cellStep = ${step('rib')};
float groove = 0.5 + 0.5 * cos(6.28318 * vPatternCm.x / cellStep);
paint = vec3(1.0 - 0.3 * groove * patternFade(vPatternCm.x, cellStep));
`,
  // Вязаные «косы»: продольные жгуты шириной 3 см через 5 см. В жгуте две пряди
  // перекручиваются с шагом 4 см (светлые валики, между ними тень), по бокам жгута —
  // тёмные дорожки изнаночных петель. Только светотень, цвет пряжи тот же.
  cable: `
float cellStep = ${step('cable')};
float across = mod(vPatternCm.x, cellStep) - cellStep * 0.5;
float twist = 0.7 * sin(6.28318 * vPatternCm.y / 4.0);
float strand = 1.0 - smoothstep(0.3, 0.75, min(abs(across - twist), abs(across + twist)));
float inCable = 1.0 - smoothstep(1.3, 1.6, abs(across));
float channel = smoothstep(1.5, 1.75, abs(across)) * (1.0 - smoothstep(2.05, 2.3, abs(across)));
float fade = patternFade(vPatternCm.x, 1.5);
float shade = inCable * 0.3 * (1.0 - strand) + 0.32 * channel - inCable * 0.08 * strand;
paint = vec3(1.0 - shade * fade);
`,
  // Мелкие цветы о пяти лепестках, по одному в ячейке со случайным сдвигом и
  // поворотом. Ячейки ровные (без сдвига рядов) и цветок целиком внутри своей ячейки,
  // поэтому на боковом шве, где развёртка начинается заново, он не обрезается.
  floral: `
float cellStep = ${step('floral')};
vec2 floralPoint = vPatternCm;
vec2 cell = floor(floralPoint / cellStep);
float seed = patternHash(cell);
vec2 center = (cell + 0.5) * cellStep + (vec2(seed, fract(seed * 7.13)) - 0.5) * 0.9;
vec2 petal = floralPoint - center;
float angle = atan(petal.y, petal.x) + seed * 6.28318;
float radius = 0.55 * (0.62 + 0.38 * cos(5.0 * angle));
float soft = fwidth(vPatternCm.x) * 0.75 + 1e-4;
float fade = patternFade(vPatternCm.x, cellStep);
float flower = (1.0 - smoothstep(radius - soft, radius + soft, length(petal)));
float middle = (1.0 - smoothstep(0.16 - soft, 0.16 + soft, length(petal)));
paint = mix(vec3(1.0), patternInkA, mix(0.12, flower, fade));
paint = mix(paint, patternInkB, middle * fade);
patternInk = mix(0.12, flower, fade);
`,
  // Ажурная вязка: ромбы из сквозных дырочек-«глазков» (по 8 на сторонах ромба и один
  // крупнее в центре), вокруг каждой — валик стянутых петель чуть темнее. Дырочка — это
  // прозрачность (alpha), её сглаживает alphaToCoverage материала; издалека, где дырочки
  // мельче пикселя, ткань просто чуть просвечивает на их долю площади.
  openwork: `
float cellStep = ${step('openwork')};
float halfCell = cellStep * 0.5;
vec2 local = mod(vPatternCm, cellStep) - halfCell;
// Ближайший глазок на стороне ромба |x| + |y| = halfCell: шаг по x — четверть ячейки.
float snappedX = clamp(floor(local.x / (cellStep * 0.25) + 0.5) * cellStep * 0.25, -halfCell, halfCell);
vec2 side = vec2(snappedX, (local.y < 0.0 ? -1.0 : 1.0) * (halfCell - abs(snappedX)));
float soft = fwidth(vPatternCm.x) * 0.75 + 1e-4;
float fade = patternFade(vPatternCm.x, cellStep * 0.25);
float sideHole = length((local - side) / vec2(0.26, 0.32));
float centerHole = length(local / vec2(0.38, 0.46));
float eyelet = min(sideHole, centerHole);
float hole = 1.0 - smoothstep(1.0 - soft / 0.26, 1.0 + soft / 0.26, eyelet);
float rim = 1.0 - smoothstep(1.0, 1.8, eyelet);
paint = vec3(1.0 - 0.35 * rim * fade);
diffuseColor.a *= 1.0 - mix(0.1, hole, fade);
`,
}

/**
 * Объявляет развёртку ткани в сантиметрах (vPatternCm) в обоих шейдерах, один раз: она
 * нужна и рисунку, и отделке ткани (finishShader.ts).
 */
export function addFabricCoordinates(shader: PatchableShader): void {
  if (shader.vertexShader.includes('vPatternCm')) return
  shader.vertexShader = insertAfter(
    insertAfter(shader.vertexShader, '#include <common>', 'varying vec2 vPatternCm;'),
    '#include <begin_vertex>',
    `vPatternCm = uv * ${TEXTURE_UNIT_CM.toFixed(1)};`,
  )
  shader.fragmentShader = insertAfter(
    shader.fragmentShader,
    '#include <common>',
    'varying vec2 vPatternCm;',
  )
}

/** Ключ программы шейдера для рисунка: код у каждого вида свой. */
export function patternProgramKey(pattern: FabricPattern | null): string {
  return pattern ? `pattern-${pattern.kind}` : 'plain'
}

/**
 * Добавляет рисунок в шейдер ткани. Вызывается после patchReverseSide: код вставляется
 * сразу за цветом вершин и поэтому выполняется раньше изнанки, рисунок есть с обеих
 * сторон ткани (у тканой клетки и полоски нить окрашена насквозь).
 */
export function patchFabricPattern(shader: PatchableShader, pattern: FabricPattern): void {
  shader.uniforms.patternInkA = { value: [...pattern.inkA] }
  shader.uniforms.patternInkB = { value: [...pattern.inkB] }
  addFabricCoordinates(shader)
  // patternInk объявлена вне блока: её читает код прозрачности ткани, который идёт следом.
  shader.fragmentShader = insertAfter(
    insertAfter(shader.fragmentShader, 'varying vec2 vPatternCm;', HELPERS),
    '#include <color_fragment>',
    `float patternInk = 0.0;\n{\nvec3 paint = vec3(1.0);\n${BODIES[pattern.kind]}\ndiffuseColor.rgb *= paint;\n}`,
  )
}
