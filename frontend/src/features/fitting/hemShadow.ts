// Тень под краями одежды: под подолом, манжетой и низом штанины рассеянный свет сверху
// закрыт тканью, поэтому ноги под юбкой, запястья под манжетой и брюки под подолом свитера
// темнее. Каждый открытый край вещи — «диск», закрывающий свет; затенение считается кодом
// в цветах вершин один раз при построении сцены: без шейдеров, карт теней и постобработки.
import type { MeshData } from '../avatar/loft'
import { length, normalize, subtract, type Vec3 } from './surfacePath'
import type { GarmentSceneData } from './scene'

/** Открытый нижний край детали: центр, ось внутрь детали и средний радиус, см. */
export interface Opening {
  center: Vec3
  /** Единичный вектор от края внутрь детали (у подола — вверх). */
  axis: Vec3
  radius: number
}

/** Насколько сильно край может затемнить то, что под ним (доля света). */
const HEM_SHADOW_MAX = 0.7
/** Через сколько колец от края берётся второй центр, чтобы найти ось детали. */
const AXIS_ROWS = 4
/** Где по расстоянию от оси (в радиусах края) тень начинает и заканчивает сходить на нет. */
const LATERAL_START = 0.9
const LATERAL_END = 1.3
/** На какой глубине под тканью (в радиусах края) тень от края начинает и перестаёт спадать. */
const INSIDE_START = 0.3
const INSIDE_END = 1
/** Степень доли закрытого неба: насколько быстро тень светлеет ниже края. */
const CONTACT_POWER = 1.5

/** Читает три числа массива по номеру вершины. */
function vectorAt(array: Float32Array, index: number): Vec3 {
  return [
    array[index * 3] as number,
    array[index * 3 + 1] as number,
    array[index * 3 + 2] as number,
  ]
}

/** Центр кольца решётки (без дубля шва в последнем столбце). */
function rowCenter(mesh: MeshData, row: number, columns: number): Vec3 {
  const around = columns - 1
  const sum: Vec3 = [0, 0, 0]
  for (let column = 0; column < around; column += 1) {
    const point = vectorAt(mesh.positions, row * columns + column)
    for (let axis = 0; axis < 3; axis += 1) sum[axis] += point[axis]
  }
  return [sum[0] / around, sum[1] / around, sum[2] / around]
}

/** Скалярное произведение. */
function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

/** Открытый нижний край детали или null, если низ закрыт (шаговый шов, купол). */
export function bottomOpening(mesh: MeshData): Opening | null {
  const layout = mesh.layout
  if (!layout || !layout.openBottom || layout.lastRow <= layout.firstRow) return null
  const { columns, firstRow } = layout
  const center = rowCenter(mesh, firstRow, columns)
  const inner = rowCenter(mesh, Math.min(firstRow + AXIS_ROWS, layout.lastRow), columns)
  const axis = normalize(subtract(inner, center))
  let radius = 0
  for (let column = 0; column < columns - 1; column += 1) {
    const offset = subtract(vectorAt(mesh.positions, firstRow * columns + column), center)
    // Радиус — расстояние до оси детали, без смещения вдоль неё (подол провисает волной).
    const along = dot(offset, axis)
    radius += length([
      offset[0] - along * axis[0],
      offset[1] - along * axis[1],
      offset[2] - along * axis[2],
    ])
  }
  return { center, axis, radius: radius / (columns - 1) }
}

/** Плавный спад от 1 (до start) к 0 (после end). */
function fadeOut(value: number, start: number, end: number): number {
  const t = Math.min(Math.max((value - start) / (end - start), 0), 1)
  return 1 - t * t * (3 - 2 * t)
}

/**
 * Доля рассеянного света, закрытая краем, для точки с нормалью normal, 0..1.
 * Над точкой на оси край — диск радиуса R на высоте h: он закрывает 1 − h/√(h² + R²)
 * неба. Это доля по телесному углу; рассеянный свет на боковую поверхность (ноги, руки)
 * приходит в основном сбоку, а диск над ней почти в зените, поэтому доля возводится в
 * степень CONTACT_POWER: тень густая у самого края и быстро светлеет ниже, как контактная
 * тень. Точка дальше от оси, чем край, почти не видит изнанку и не затеняется.
 * Поверхность, обращённая к краю (вверх, к подолу), темнеет сильнее, чем обращённая вниз.
 */
export function openingShadow(point: Vec3, normal: Vec3, opening: Opening): number {
  const toCenter = subtract(opening.center, point)
  // h > 0 — точка ниже края, снаружи вещи; h < 0 — уже под тканью.
  const height = dot(toCenter, opening.axis)
  const along: Vec3 = [
    toCenter[0] - height * opening.axis[0],
    toCenter[1] - height * opening.axis[1],
    toCenter[2] - height * opening.axis[2],
  ]
  const lateral = length(along) / opening.radius
  const nearAxis = fadeOut(lateral, LATERAL_START, LATERAL_END)
  if (nearAxis <= 0) return 0
  // Под тканью у самого края темно, но глубже внутри (и выше вещи: голова над худи)
  // край уже ничего не закрывает.
  const disk =
    height >= 0
      ? (1 - height / Math.hypot(height, opening.radius)) ** CONTACT_POWER
      : fadeOut(-height / opening.radius, INSIDE_START, INSIDE_END)
  const facing = 0.75 + 0.25 * dot(normal, opening.axis)
  return Math.min(Math.max(disk * nearAxis * facing, 0), 1)
}

/** Затеняет вершины сетки под краями openings (цвета умножаются на долю света). */
export function shadeUnderOpenings(mesh: MeshData, openings: Opening[]): MeshData {
  if (openings.length === 0) return mesh
  const colors = mesh.colors.slice()
  const count = mesh.positions.length / 3
  for (let index = 0; index < count; index += 1) {
    const point = vectorAt(mesh.positions, index)
    const normal = vectorAt(mesh.normals, index)
    let shadow = 0
    for (const opening of openings) shadow = Math.max(shadow, openingShadow(point, normal, opening))
    const light = 1 - HEM_SHADOW_MAX * shadow
    for (let channel = 0; channel < 3; channel += 1) colors[index * 3 + channel] *= light
  }
  return { ...mesh, colors }
}

/** Открытые нижние края всех деталей вещи. */
export function garmentOpenings(data: GarmentSceneData): Opening[] {
  return data.meshes.flatMap((mesh) => {
    const opening = bottomOpening(mesh)
    return opening ? [opening] : []
  })
}

/**
 * Тень под краями для всего образа: тело затеняется краями всех вещей, а каждая вещь —
 * краями вещей, надетых поверх неё (garments идут снизу вверх по слоям).
 */
export function shadeOutfitUnderHems(
  bodyData: MeshData[],
  garments: GarmentSceneData[],
): { bodyData: MeshData[]; garments: GarmentSceneData[] } {
  const openings = garments.map(garmentOpenings)
  const all = openings.flat()
  return {
    bodyData: bodyData.map((mesh) => shadeUnderOpenings(mesh, all)),
    garments: garments.map((data, index) => {
      const above = openings.slice(index + 1).flat()
      if (above.length === 0) return data
      return {
        meshes: data.meshes.map((mesh) => shadeUnderOpenings(mesh, above)),
        trims: shadeUnderOpenings(data.trims, above),
        collars: data.collars.map((mesh) => shadeUnderOpenings(mesh, above)),
        facings: data.facings.map((mesh) => shadeUnderOpenings(mesh, above)),
        linings: data.linings.map((mesh) => shadeUnderOpenings(mesh, above)),
      }
    }),
  }
}
