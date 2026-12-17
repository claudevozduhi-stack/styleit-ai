// Вещи образа для сцены: одежда — слоями на манекен, пара обуви — вместо нейтральной,
// остальное — аксессуары поверх одежды. Чистые функции без three.js.
import type { SizeOption } from '../../../types/analysis'
import { isAccessory, type Category } from '../../../types/catalog'
import type { FootwearGarment } from '../footwear'
import type { GarmentPart } from '../garment'
import type { SceneGarment } from '../layers'
import type { SceneAccessory } from './accessories'

/** Вещь образа с выбранным размером, как она приходит со страницы. */
export interface OutfitPiece {
  category: Category
  colorHex: string
  title: string
  option: SizeOption
}

/** Образ, разобранный для сцены. */
export interface SceneOutfit {
  garments: SceneGarment[]
  /** Пара из каталога; null — манекен обут в нейтральную пару под вещи. */
  shoe: FootwearGarment | null
  accessories: SceneAccessory[]
}

/** Разбирает вещи образа (порядок одежды сохраняется: низ, верх, верхняя одежда). */
export function splitOutfit(pieces: readonly OutfitPiece[]): SceneOutfit {
  const garments: SceneGarment[] = []
  const accessories: SceneAccessory[] = []
  let shoe: FootwearGarment | null = null
  for (const piece of pieces) {
    const { category, colorHex, title } = piece
    if (!isAccessory(category)) garments.push({ category, colorHex, title, option: piece.option })
    else if (category === 'shoes') shoe = { category, colorHex, title }
    else accessories.push({ category, colorHex, title })
  }
  return { garments, shoe, accessories }
}

/** Низ, на поясе которого лежит ремень. */
const BELTED: ReadonlySet<Category> = new Set<Category>(['trousers', 'jeans', 'skirt'])

/** Верхний край брюк или юбки (наибольшая высота туловищной детали), см; нет низа — null. */
export function waistbandTop(
  garments: readonly SceneGarment[],
  parts: readonly GarmentPart[][],
): number | null {
  const index = garments.findIndex((garment) => BELTED.has(garment.category))
  if (index < 0) return null
  const rings = (parts[index] ?? [])
    .filter((part) => part.kind === 'torso')
    .flatMap((part) => part.rings)
  return rings.length > 0 ? Math.max(...rings.map((ring) => ring.y)) : null
}
