// Разъёмные стыки витринного манекена: тонкие канавки там, где у настоящего манекена
// снимаются части — на шее, у плеча и на запястьях. Каждый стык — плоскость поперёк кости.
// Для каждой вершины хранятся три расстояния (до плоскости шеи, плеча и запястья своей
// стороны) и три маски, где стык виден. Расстояние до плоскости — линейная функция
// координат, поэтому внутри треугольника оно интерполируется точно, и шейдер рисует по нему
// ровную тонкую линию (см. fitting/mannequinShader.ts). Маски плавные: линия мягко гаснет
// у подмышки, а не обрывается ступенькой. Чистые функции без three.js.
import { jointPosition, type HumanModel } from './humanModel'

type Vec3 = [number, number, number]

/** Плоскость стыка и область вокруг оси кости, в которой стык виден. */
export interface SeamPlane {
  /** Точка на оси кости, через которую проходит плоскость (см). */
  point: Vec3
  /** Единичная нормаль плоскости — направление кости. */
  normal: Vec3
  /** Радиус цилиндра вокруг оси (см): внутри стык виден полностью, дальше гаснет. */
  radius: number
}

/** Стыки тела: шея одна, плечи и запястья — для стороны x > 0 и x < 0. */
export interface SeamSet {
  neck: SeamPlane
  shoulders: { positive: SeamPlane; negative: SeamPlane }
  wrists: { positive: SeamPlane; negative: SeamPlane }
}

/** Атрибуты стыков: по три числа на вершину (шея, плечо, запястье). */
export interface SeamAttributes {
  /** Расстояние до плоскости стыка со знаком (см). */
  distances: Float32Array
  /** Видимость стыка в вершине (0..1). */
  masks: Float32Array
}

/**
 * Где проходит стык: доля длины кости от первого сустава ко второму и радиус области (см).
 * Доли подобраны по сечениям сетки MakeHuman: середина шеи, верх плеча ниже дельты,
 * самое узкое место запястья.
 */
const SEAM_LAYOUT = {
  neck: { share: 0.35, radius: 8 },
  shoulder: { share: 0.22, radius: 7 },
  wrist: { share: 0.95, radius: 3.6 },
} as const

/** На сколько сантиметров за радиусом области стык гаснет до нуля. */
const RADIAL_FADE_CM = 1.5
/** Доля веса руки, с которой стык на руке начинает проявляться и виден полностью. */
const ARM_WEIGHT_FADE = { from: 0.55, to: 0.85 } as const

function subtract(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

/** Плавная ступенька 0..1 между edge0 и edge1. */
function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.min(Math.max((value - edge0) / (edge1 - edge0), 0), 1)
  return t * t * (3 - 2 * t)
}

/** Плоскость поперёк кости from→to на доле share её длины. */
function planeAcross(from: Vec3, to: Vec3, share: number, radius: number): SeamPlane {
  const axis = subtract(to, from)
  const length = Math.hypot(...axis)
  if (length === 0) throw new RangeError('Суставы стыка совпадают')
  return {
    point: [from[0] + axis[0] * share, from[1] + axis[1] * share, from[2] + axis[2] * share],
    normal: [axis[0] / length, axis[1] / length, axis[2] / length],
    radius,
  }
}

/** Плоскости всех стыков подогнанного тела (positions — с центрами суставов, в см). */
export function seamPlanes(model: HumanModel, positions: Float32Array): SeamSet {
  const joint = (name: string) => jointPosition(model, positions, name)
  const { neck, shoulder, wrist } = SEAM_LAYOUT
  // В MakeHuman «левая» сторона лежит при x > 0.
  const side = (prefix: 'l' | 'r') => {
    const elbow = joint(`${prefix}-elbow`)
    return {
      shoulder: planeAcross(joint(`${prefix}-shoulder`), elbow, shoulder.share, shoulder.radius),
      wrist: planeAcross(elbow, joint(`${prefix}-hand`), wrist.share, wrist.radius),
    }
  }
  const positive = side('l')
  const negative = side('r')
  return {
    neck: planeAcross(joint('neck'), joint('head'), neck.share, neck.radius),
    shoulders: { positive: positive.shoulder, negative: negative.shoulder },
    wrists: { positive: positive.wrist, negative: negative.wrist },
  }
}

/** Расстояние до плоскости вдоль нормали и видимость по удалению от оси кости. */
function planeSample(point: Vec3, plane: SeamPlane): { distance: number; radial: number } {
  const offset = subtract(point, plane.point)
  const distance = dot(offset, plane.normal)
  const radialDistance = Math.sqrt(Math.max(dot(offset, offset) - distance * distance, 0))
  const radial = 1 - smoothstep(plane.radius, plane.radius + RADIAL_FADE_CM, radialDistance)
  return { distance, radial }
}

/**
 * Атрибуты стыков для вершин тела. Стыки рук видны только там, где вершина движется вместе
 * с рукой (вес руки), поэтому плоскость плеча не рисует линию на боку туловища.
 */
export function seamAttributes(
  model: HumanModel,
  positions: Float32Array,
  seams: SeamSet,
): SeamAttributes {
  const count = model.vertexCount
  const distances = new Float32Array(count * 3)
  const masks = new Float32Array(count * 3)
  for (let vertex = 0; vertex < count; vertex += 1) {
    const point: Vec3 = [
      positions[vertex * 3] as number,
      positions[vertex * 3 + 1] as number,
      positions[vertex * 3 + 2] as number,
    ]
    // Сторона выбирается по знаку x: на середине тела масок рук всё равно нет.
    const sideKey = point[0] >= 0 ? 'positive' : 'negative'
    const onArm = smoothstep(
      ARM_WEIGHT_FADE.from,
      ARM_WEIGHT_FADE.to,
      model.armWeights[vertex] as number,
    )
    const samples = [
      { ...planeSample(point, seams.neck), weight: 1 },
      { ...planeSample(point, seams.shoulders[sideKey]), weight: onArm },
      { ...planeSample(point, seams.wrists[sideKey]), weight: onArm },
    ]
    samples.forEach((sample, channel) => {
      distances[vertex * 3 + channel] = sample.distance
      masks[vertex * 3 + channel] = sample.radial * sample.weight
    })
  }
  return { distances, masks }
}
