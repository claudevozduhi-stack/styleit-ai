// Износ джинсов: «варка» осветляет деним там, где ткань трётся и тянется. Светлее перед
// бёдер и колени, сзади сиденье, низ штанин; у паха — «усы», веер светлых заломов от
// гульфика к бокам. Считается в цветах вершин один раз при построении вещи.
import type { MeshData } from '../avatar/loft'
import type { Landmarks } from '../avatar/sections'

/** Самое сильное осветление: доля подмеса выгоревшего цвета. */
const MAX_WEAR = 0.85
/** Выгоревший деним: насколько он светлее и бледнее нового. */
const FADED_LIFT = 0.6
const FADED_DESATURATE = 0.25
/**
 * «Усы»: линии h = offset − slope·u от гульфика к бокам (u — расстояние от середины
 * тела, h — высота над пахом, см), где они начинаются и кончаются по u, их ширина.
 */
const WHISKER_OFFSETS = [7, 4.5, 2, -0.5, -3]
const WHISKER_SLOPE = 0.45
const WHISKER_FROM_CM = 3
const WHISKER_TO_CM = 15
const WHISKER_WIDTH_CM = 1

/** Гауссов колокол с центром center и полушириной width. */
function bell(value: number, center: number, width: number): number {
  return Math.exp(-(((value - center) / width) ** 2))
}

/** Плавный рост от 0 (до start) к 1 (после end). */
function smooth(value: number, start: number, end: number): number {
  const t = Math.min(Math.max((value - start) / (end - start), 0), 1)
  return t * t * (3 - 2 * t)
}

/** Сила «усов» в точке спереди: x — от середины тела, h — высота над пахом, см. */
export function whiskers(x: number, height: number): number {
  const across = Math.abs(x)
  if (across < WHISKER_FROM_CM || across > WHISKER_TO_CM) return 0
  const span = (across - WHISKER_FROM_CM) / (WHISKER_TO_CM - WHISKER_FROM_CM)
  const taper = Math.sin(Math.PI * span)
  let strength = 0
  for (const offset of WHISKER_OFFSETS) {
    // Расстояние до линии по нормали к ней.
    const distance = (height - offset + WHISKER_SLOPE * across) / Math.hypot(1, WHISKER_SLOPE)
    strength = Math.max(strength, bell(distance, 0, WHISKER_WIDTH_CM) * taper)
  }
  return strength
}

/**
 * Доля «варки» 0..1 в точке point с нормалью normal: перед бёдер и колени, сиденье
 * сзади, «усы» у паха и потёртый низ штанины (hemY — высота низа этой детали).
 */
export function denimWear(
  point: readonly [number, number, number],
  normal: readonly [number, number, number],
  landmarks: Landmarks,
  hemY: number,
): number {
  const [x, y] = point
  const front = smooth(normal[2], 0.1, 0.7)
  const back = smooth(-normal[2], 0.1, 0.7)
  const thighCenter = (landmarks.crotchY + landmarks.kneeY) / 2 + 4
  const thighHalf = (landmarks.crotchY - landmarks.kneeY) / 2
  const thigh = 0.7 * front * bell(y, thighCenter, thighHalf)
  const knee = 0.8 * front * bell(y, landmarks.kneeY, 6)
  const seat = 0.6 * back * bell(y, (landmarks.hipsY + landmarks.crotchY) / 2, 7)
  const whisker = 0.95 * front * whiskers(x, y - landmarks.crotchY)
  const hem = 0.6 * bell(y, hemY, 1.8)
  return Math.min(Math.max(thigh, knee, seat, whisker, hem), 1) * MAX_WEAR
}

/** Выгоревший цвет: светлее и бледнее, тон сохраняется. */
export function fadedColor(color: readonly [number, number, number]): [number, number, number] {
  const gray = (color[0] + color[1] + color[2]) / 3
  return color.map((channel) => {
    const pale = channel + (gray - channel) * FADED_DESATURATE
    return pale + (1 - pale) * FADED_LIFT
  }) as [number, number, number]
}

/** Высота низа детали: центр нижнего кольца решётки (или самая низкая вершина). */
function hemHeight(mesh: MeshData): number {
  const layout = mesh.layout
  if (layout?.openBottom) {
    let sum = 0
    for (let column = 0; column < layout.columns - 1; column += 1)
      sum += mesh.positions[(layout.firstRow * layout.columns + column) * 3 + 1] as number
    return sum / (layout.columns - 1)
  }
  // Закрытый низ (шаговый шов у туловища джинсов): потёртого края нет.
  return Number.NEGATIVE_INFINITY
}

/** Джинсы после «варки»: цвета вершин осветлены по denimWear. */
export function wearDenim(mesh: MeshData, landmarks: Landmarks): MeshData {
  const colors = mesh.colors.slice()
  const hemY = hemHeight(mesh)
  const count = mesh.positions.length / 3
  for (let vertex = 0; vertex < count; vertex += 1) {
    const at = (array: Float32Array) =>
      [array[vertex * 3], array[vertex * 3 + 1], array[vertex * 3 + 2]] as [number, number, number]
    const wear = denimWear(at(mesh.positions), at(mesh.normals), landmarks, hemY)
    if (wear <= 0) continue
    const color = at(colors)
    const faded = fadedColor(color)
    for (let channel = 0; channel < 3; channel += 1)
      colors[vertex * 3 + channel] = color[channel]! + (faded[channel]! - color[channel]!) * wear
  }
  return { ...mesh, colors }
}
