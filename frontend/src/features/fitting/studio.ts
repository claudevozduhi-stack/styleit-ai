// Фотостудия вокруг манекена: круглая бесшовная циклорама (пол плавно переходит в стену
// без угла, со всех сторон — камера вращается вокруг манекена) и мягкие контактные тени,
// которые темнеют там, где предмет почти касается поверхности. Чистые функции без three.js;
// все длины в сантиметрах, как у сеток тела.

type Vec3 = readonly [number, number, number]

/** Масштаб сцены: сетки заданы в сантиметрах, сцена three.js — в метрах. */
export const CM_TO_M = 0.01

/**
 * Тип карты теней для Canvas: «variance» (VSM) размывает край тени на shadow-radius
 * текселей. Прежний «soft» (PCFSoftShadowMap) радиус не учитывает вовсе, поэтому тень на
 * полу была плоским серым силуэтом с резким краем.
 */
export const SHADOW_TYPE = 'variance' as const

/**
 * Карта теней основного света. Тексель ~2–5 мм: при радиусе размытия край тени мягкий на
 * несколько сантиметров, как от софтбокса. Малое смещение по нормали (м): при 2 см тень
 * отрывалась от стоп и между ступнями и тенью оставался светлый просвет.
 */
export const SHADOW = {
  mapSize: 1024,
  bias: -0.0002,
  normalBias: 0.004,
  radius: 10,
  blurSamples: 16,
} as const

/** Размеры циклорамы (см): радиус ровного пола, радиус скругления, высота стены. */
export const CYCLORAMA = { floorRadius: 480, coveRadius: 160, wallHeight: 700 } as const
/** Шагов дуги скругления: переход пола в стену без видимых граней. */
const COVE_STEPS = 24

/**
 * Профиль циклорамы для тела вращения (пары «радиус, высота», см): от центра пола наружу,
 * четверть окружности скругления и вертикальная стена до верха.
 */
export function cycloramaProfile(): Array<[number, number]> {
  const { floorRadius, coveRadius, wallHeight } = CYCLORAMA
  const profile: Array<[number, number]> = [
    [0, 0],
    [floorRadius * 0.5, 0],
  ]
  for (let step = 0; step <= COVE_STEPS; step += 1) {
    // Центр дуги над краем пола: угол от «вниз» до «наружу».
    const angle = (step / COVE_STEPS) * (Math.PI / 2)
    profile.push([floorRadius + coveRadius * Math.sin(angle), coveRadius * (1 - Math.cos(angle))])
  }
  profile.push([floorRadius + coveRadius, wallHeight])
  return profile
}

/** Цвета студии (sRGB, 0..1): светлое пятно под манекеном, пол к краю и стена к верху. */
const BACKDROP_TONES = {
  spot: 0.965,
  floorEdge: 0.905,
  cove: 0.915,
  wallTop: 0.955,
} as const
/** Радиус светлого пятна на полу (см) и тёплый оттенок бумажного фона (множители RGB). */
const SPOT_RADIUS_CM = 220
const PAPER_TINT: Vec3 = [1, 0.988, 0.968]

/** Плавная ступенька 0..1 между edge0 и edge1. */
function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.min(Math.max((value - edge0) / (edge1 - edge0), 0), 1)
  return t * t * (3 - 2 * t)
}

/**
 * Яркость фона в точке циклорамы (радиус от центра и высота, см). Как на фото в студии:
 * под манекеном пол освещён сильнее, к краю темнеет, в скруглении мягкий полутон, а стена
 * светлеет кверху, где на неё падает свет софтбоксов.
 */
export function backdropShade(radius: number, height: number): [number, number, number] {
  const { spot, floorEdge, cove, wallTop } = BACKDROP_TONES
  const onFloor = spot + (floorEdge - spot) * smoothstep(0, SPOT_RADIUS_CM * 2, radius)
  const coveShare = smoothstep(0, CYCLORAMA.coveRadius, height)
  const wallShare = smoothstep(CYCLORAMA.coveRadius, CYCLORAMA.wallHeight * 0.6, height)
  const tone = height <= 0 ? onFloor : onFloor + (cove - onFloor) * coveShare
  const value = tone + (wallTop - tone) * wallShare
  return [value * PAPER_TINT[0], value * PAPER_TINT[1], value * PAPER_TINT[2]]
}

/** Сетка контактной тени: квадратная решётка на плоскости y = 0 и тёмность вершин 0..1. */
export interface ContactShadowGrid {
  /** Вершины решётки (x, 0, z), см. */
  positions: Float32Array
  /** Тёмность тени в вершине (0 — нет тени). */
  darkness: Float32Array
  indices: Uint32Array
}

/** Параметры контактной тени. */
export interface ContactShadowOptions {
  /** Центр решётки на плоскости (x, z), см. */
  center: readonly [number, number]
  /** Половина стороны решётки, см. */
  halfSize: number
  /** Ячеек решётки по стороне. */
  cells: number
  /** Размытие тени у самой поверхности, см; растёт с высотой точки над ней. */
  softness: number
  /** Выше этой высоты над плоскостью точка тени не даёт, см. */
  reach: number
  /** Наибольшая тёмность тени. */
  strength: number
}

/** Насколько размытие тени растёт с каждым сантиметром высоты точки над плоскостью. */
const SOFTNESS_PER_CM = 0.5

/**
 * Контактная тень от точек над плоскостью (высота — points[i][1] над ней). Каждая точка
 * даёт под собой гауссово пятно: чем ниже точка, тем темнее и резче. В вершине берётся
 * самое тёмное пятно, а не сумма, поэтому густые места сетки не темнее редких.
 */
export function contactShadowGrid(
  points: Vec3[],
  options: ContactShadowOptions,
): ContactShadowGrid {
  const { center, halfSize, cells, softness, reach, strength } = options
  const side = cells + 1
  const positions = new Float32Array(side * side * 3)
  const darkness = new Float32Array(side * side)
  const casters = points
    .filter((point) => point[1] >= 0 && point[1] < reach)
    .map((point) => ({
      x: point[0],
      z: point[2],
      weight: 1 - smoothstep(0, reach, point[1]),
      spread: 2 * (softness + point[1] * SOFTNESS_PER_CM) ** 2,
    }))
  for (let row = 0; row < side; row += 1) {
    for (let column = 0; column < side; column += 1) {
      const vertex = row * side + column
      const x = center[0] - halfSize + (2 * halfSize * column) / cells
      const z = center[1] - halfSize + (2 * halfSize * row) / cells
      positions.set([x, 0, z], vertex * 3)
      let shade = 0
      for (const caster of casters) {
        const distance = (x - caster.x) ** 2 + (z - caster.z) ** 2
        shade = Math.max(shade, caster.weight * Math.exp(-distance / caster.spread))
      }
      darkness[vertex] = shade * strength
    }
  }
  return { positions, darkness, indices: gridIndices(cells) }
}

/** Треугольники квадратной решётки cells × cells. */
function gridIndices(cells: number): Uint32Array {
  const side = cells + 1
  const indices = new Uint32Array(cells * cells * 6)
  let cursor = 0
  for (let row = 0; row < cells; row += 1) {
    for (let column = 0; column < cells; column += 1) {
      const corner = row * side + column
      // Обход против часовой стрелки при взгляде сверху: лицевая сторона смотрит вверх.
      indices.set(
        [corner, corner + side, corner + 1, corner + 1, corner + side, corner + side + 1],
        cursor,
      )
      cursor += 6
    }
  }
  return indices
}
