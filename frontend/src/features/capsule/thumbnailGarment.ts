// Миниатюра вещи для карточек капсулы в виде каталожного фото: какую вещь и на какой
// фигуре строить, и как навести на неё камеру. Чистые функции без three.js: их проверяют unit-тесты.
// Фото магазинов не используются (авторское право): картинку рисует наш 3D-код.
import type { MeshData } from '../avatar/loft'
import type { SizeOption } from '../../types/analysis'
import type { BodyGender, Measurements } from '../../types/body'
import { isAccessory, type Product } from '../../types/catalog'
import type { SceneAccessory } from '../fitting/accessories/accessories'
import type { SceneGarment } from '../fitting/layers'
import type { GarmentSceneData } from '../fitting/scene'

/**
 * Размер «как задумано»: без зон размерной сетки запас по всей вещи берётся базовый из
 * выкройки, без натяжения и мешковатости, как на витринном манекене.
 */
export const NEUTRAL_SIZE: SizeOption = { size_label: '', size_order: 0, zones: [], score: 1 }

/**
 * Стандартная фигура под вещь: средний рост и почти прямые бока (талия близка к груди и
 * бёдрам), чтобы вещь выглядела не надетой на человека, а сложенной ровно, как на фото
 * товара. Одна для всех: миниатюра не подгоняется под мерки пользователя.
 */
export const STANDARD_FIGURES: Record<BodyGender, Measurements> = {
  female: { gender: 'female', heightCm: 168, weightKg: 58, chestCm: 86, waistCm: 78, hipsCm: 90 },
  male: { gender: 'male', heightCm: 180, weightKg: 75, chestCm: 98, waistCm: 90, hipsCm: 96 },
}

/** Фигура для вещи: стандартная фигура её пола (унисекс — женская). */
export function thumbnailMeasurements(product: Pick<Product, 'gender'>): Measurements {
  return STANDARD_FIGURES[product.gender === 'male' ? 'male' : 'female']
}

/**
 * Что рисовать на миниатюре: одежду в цветах товара и нейтральном размере или аксессуар.
 * Обувь без скана стоп не строится — у неё миниатюры нет (null), карточка остаётся цветной.
 */
export type ThumbnailSubject =
  { kind: 'garment'; garment: SceneGarment } | { kind: 'accessory'; accessory: SceneAccessory }

/** Предмет миниатюры для товара; null — миниатюры у товара нет. */
export function thumbnailSubject(
  product: Pick<Product, 'category' | 'color_hex' | 'title'>,
): ThumbnailSubject | null {
  const { category, color_hex: colorHex, title } = product
  if (!isAccessory(category)) {
    return { kind: 'garment', garment: { category, colorHex, title, option: NEUTRAL_SIZE } }
  }
  if (category === 'shoes') return null
  return { kind: 'accessory', accessory: { category, colorHex, title } }
}

/** Одежда для 3D-сцены в цветах товара и нейтральном размере. */
export function thumbnailGarment(
  product: Pick<Product, 'category' | 'color_hex' | 'title'>,
): SceneGarment {
  const subject = thumbnailSubject(product)
  if (subject?.kind !== 'garment') throw new RangeError(`${product.category} — не одежда`)
  return subject.garment
}

/** Ключ кэша миниатюры: вещь одинакова для всех, поэтому достаточно ID товара. */
export function thumbnailKey(productId: number): string {
  return String(productId)
}

/** Габариты сетки: минимум и максимум по осям x, y, z, см. */
export interface Bounds {
  min: [number, number, number]
  max: [number, number, number]
}

/** Габариты всех сеток вещи (ткань, воротники, подгибы, подкладка); null — сеток нет. */
export function garmentBounds(data: GarmentSceneData): Bounds | null {
  return meshBounds([...data.meshes, ...data.collars, ...data.facings, ...data.linings])
}

/** Габариты набора сеток; null — сеток нет. */
export function meshBounds(meshes: readonly MeshData[]): Bounds | null {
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
