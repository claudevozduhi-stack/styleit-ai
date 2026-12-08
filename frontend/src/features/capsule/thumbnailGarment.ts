// Миниатюра вещи для карточек капсулы в виде каталожного фото: какую вещь и на какой
// фигуре строить, и как навести на неё камеру. Чистые функции без three.js: их проверяют unit-тесты.
// Фото магазинов не используются (авторское право): картинку рисует наш 3D-код.
import type { MeshData } from '../avatar/loft'
import type { SizeOption } from '../../types/analysis'
import type { BodyGender, Measurements } from '../../types/body'
import type { Product } from '../../types/catalog'
import type { SceneGarment } from '../fitting/layers'
import type { GarmentSceneData } from '../fitting/scene'

/**
 * Размер «как задумано»: без зон размерной сетки запас по всей вещи берётся базовый из
 * выкройки, без натяжения и мешковатости, как на витринном манекене.
 */
export const NEUTRAL_SIZE: SizeOption = { size_label: '', size_order: 0, zones: [], score: 1 }

/** Типичные мерки витринного манекена, когда мерок человека нет или вещь другого пола. */
export const DEFAULT_MEASUREMENTS: Record<BodyGender, Measurements> = {
  female: { gender: 'female', heightCm: 168, weightKg: 60, chestCm: 88, waistCm: 68, hipsCm: 96 },
  male: { gender: 'male', heightCm: 180, weightKg: 78, chestCm: 100, waistCm: 84, hipsCm: 100 },
}

/**
 * Фигура, на которой строится вещь: мерки человека, если вещь его пола (или унисекс),
 * иначе типичный манекен пола вещи. Так миниатюра показывает посадку на своей фигуре.
 */
export function thumbnailMeasurements(
  product: Pick<Product, 'gender'>,
  saved: Measurements | null,
): Measurements {
  if (saved && (product.gender === 'unisex' || product.gender === saved.gender)) return saved
  const gender: BodyGender =
    product.gender === 'unisex' ? (saved?.gender ?? 'female') : product.gender
  return DEFAULT_MEASUREMENTS[gender]
}

/** Вещь для 3D-сцены в цветах товара и нейтральном размере. */
export function thumbnailGarment(
  product: Pick<Product, 'category' | 'color_hex' | 'title'>,
): SceneGarment {
  return {
    category: product.category,
    colorHex: product.color_hex,
    title: product.title,
    option: NEUTRAL_SIZE,
  }
}

/**
 * Ключ кэша миниатюры: товар и фигура. Другие мерки — другая форма вещи, значит и
 * другая картинка.
 */
export function thumbnailKey(productId: number, measurements: Measurements): string {
  const { gender, heightCm, weightKg, chestCm, waistCm, hipsCm, shouldersCm, inseamCm } =
    measurements
  const body = [heightCm, weightKg, chestCm, waistCm, hipsCm, shouldersCm ?? '', inseamCm ?? '']
  return `${productId}:${gender}:${body.join('-')}`
}

/** Габариты сетки: минимум и максимум по осям x, y, z, см. */
export interface Bounds {
  min: [number, number, number]
  max: [number, number, number]
}

/** Габариты всех сеток вещи (ткань, воротники, подгибы, подкладка); null — сеток нет. */
export function garmentBounds(data: GarmentSceneData): Bounds | null {
  const meshes: MeshData[] = [...data.meshes, ...data.collars, ...data.facings, ...data.linings]
  const min: [number, number, number] = [Infinity, Infinity, Infinity]
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity]
  for (const mesh of meshes) {
    const { positions } = mesh
    for (let index = 0; index < positions.length; index += 3) {
      for (let axis = 0; axis < 3; axis += 1) {
        const value = positions[index + axis] as number
        if (value < min[axis]) min[axis] = value
        if (value > max[axis]) max[axis] = value
      }
    }
  }
  return min[0] <= max[0] ? { min, max } : null
}

/** Кадр каталожного снимка: камера строго спереди и половина высоты кадра, см. */
export interface Framing {
  position: [number, number, number]
  target: [number, number, number]
  /** Половина высоты видимой области (ортографическая камера), см. */
  halfHeight: number
}

/** Поле вокруг вещи: доля кадра, которая остаётся пустой по краям (место для метки бренда). */
const FRAME_MARGIN = 1.32
/** Вещь чуть ниже центра кадра (доля половины кадра): сверху метка бренда, снизу тень. */
const FRAME_DROP_SHARE = 0.06
/** Расстояние камеры от передней поверхности вещи, см: у ортографической камеры масштаб от него не зависит. */
const CAMERA_GAP_CM = 200

/**
 * Каталожный кадр: камера смотрит строго спереди без перспективы (как плоское фото
 * товара на белом фоне), а видимая область охватывает вещь целиком с полями: по высоте
 * или по ширине с учётом пропорций кадра — что окажется больше.
 */
export function frameGarment(bounds: Bounds, aspect: number): Framing {
  const center = bounds.min.map((low, axis) => (low + (bounds.max[axis] as number)) / 2) as [
    number,
    number,
    number,
  ]
  const width = bounds.max[0] - bounds.min[0]
  const height = bounds.max[1] - bounds.min[1]
  const halfHeight = (Math.max(height, width / aspect) / 2) * FRAME_MARGIN
  const lift = FRAME_DROP_SHARE * halfHeight
  return {
    position: [center[0], center[1] + lift, bounds.max[2] + CAMERA_GAP_CM],
    target: [center[0], center[1] + lift, center[2]],
    halfHeight,
  }
}
