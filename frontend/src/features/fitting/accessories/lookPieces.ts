// Вещи образа для сцены: одежда идёт слоями ткани по выкройке, обувь и аксессуары —
// отдельными 3D-моделями. Страницы держат один общий список (с размерами для ИИ-разбора),
// а сцене отдают его по частям. Чистые функции без three.js.
import type { SizeOption } from '../../../types/analysis'
import type { Category } from '../../../types/catalog'
import type { SceneGarment } from '../layers'
import { isAccessoryCategory, type SceneAccessory } from './accessoryKinds'

/** Вещь образа на странице: категория, цвет, название и выбранный размер. */
export interface LookPiece {
  category: Category
  colorHex: string
  title: string
  /** Название цвета из каталога (для цвета фурнитуры аксессуаров). */
  colorName?: string
  option: SizeOption
}

/** Одежда и аксессуары образа для сцены, порядок внутри каждой группы сохраняется. */
export interface SplitLook {
  garments: SceneGarment[]
  accessories: SceneAccessory[]
}

/** Делит вещи образа на одежду (слоями на манекене) и обувь с аксессуарами. */
export function splitLookPieces(pieces: readonly LookPiece[]): SplitLook {
  const garments: SceneGarment[] = []
  const accessories: SceneAccessory[] = []
  for (const piece of pieces) {
    const { category } = piece
    if (isAccessoryCategory(category)) {
      accessories.push({
        category,
        colorHex: piece.colorHex,
        title: piece.title,
        colorName: piece.colorName,
      })
    } else {
      garments.push({
        category,
        colorHex: piece.colorHex,
        title: piece.title,
        option: piece.option,
      })
    }
  }
  return { garments, accessories }
}
