// Вид аксессуара по названию товара: какая шапка, сумка или ремень нарисуется на манекене.
// Фото магазинов не используются (авторское право): форма строится кодом по словам названия.
// Чистые функции без three.js.
import type { AccessoryCategory, Category } from '../../../types/catalog'
import type { MeshData } from '../../avatar/loft'

/** Аксессуар для сцены: категория, цвет и название товара. */
export interface SceneAccessory {
  category: AccessoryCategory
  colorHex: string
  title: string
  /** Название цвета из каталога: по нему выбирается цвет фурнитуры (золото или сталь). */
  colorName?: string
}

/** Деталь аксессуара для сцены: сетка и свойства материала. */
export interface AccessoryPiece {
  data: MeshData
  /** Шероховатость: кожа блестит, вязка и войлок матовые. */
  roughness: number
  /** Металл фурнитуры (пряжка, цепочка) — 1, остальное — 0. */
  metalness: number
}

const ACCESSORY_CATEGORIES: ReadonlySet<Category> = new Set<AccessoryCategory>([
  'shoes',
  'hat',
  'bag',
  'belt',
  'scarf',
])

/** Обувь или аксессуар (а не одежда по выкройке). */
export function isAccessoryCategory(category: Category): category is AccessoryCategory {
  return ACCESSORY_CATEGORIES.has(category)
}

/** Головной убор: шапка, бейсболка, кепка-восьмиклинка (плоская) или берет. */
export type HatKind = 'beanie' | 'cap' | 'flatCap' | 'beret'

/** Вид головного убора по названию; по умолчанию — шапка. */
export function hatKindFor(title: string): HatKind {
  if (/берет/i.test(title)) return 'beret'
  if (/бейсболк|козырьк|пике/i.test(title)) return 'cap'
  if (/кепк/i.test(title)) return 'flatCap'
  return 'beanie'
}

/** Шапка в рубчик: по окружности идут мелкие вертикальные рёбра вязки. */
export function isRibbed(title: string): boolean {
  return /рубчик|вязан/i.test(title)
}

/** Сумка: рюкзак, мини-сумка, сумка-боулинг, тоут (портфель) или сумка на плечевом ремне. */
export type BagKind = 'backpack' | 'mini' | 'bowling' | 'tote' | 'shoulder'

/** Вид сумки по названию; по умолчанию — сумка на плечевом ремне. */
export function bagKindFor(title: string): BagKind {
  if (/рюкзак/i.test(title)) return 'backpack'
  if (/мини/i.test(title)) return 'mini'
  if (/боулинг/i.test(title)) return 'bowling'
  if (/тоут|портфел|шопер/i.test(title)) return 'tote'
  return 'shoulder'
}

/** Ремень: обычный кожаный, тонкий, цепочка или плетёный эластичный. */
export type BeltKind = 'regular' | 'thin' | 'chain' | 'braided'

/** Вид ремня по названию. */
export function beltKindFor(title: string): BeltKind {
  if (/цепочк|металлическ/i.test(title)) return 'chain'
  if (/плет[её]н|эластичн/i.test(title)) return 'braided'
  if (/тонк/i.test(title)) return 'thin'
  return 'regular'
}

/** Цвет металла фурнитуры: золотой у золотистых вещей, иначе светлая сталь. */
export function hardwareHex(colorName = ''): string {
  return /золот/i.test(colorName) ? '#c9a227' : '#b9b9b6'
}
