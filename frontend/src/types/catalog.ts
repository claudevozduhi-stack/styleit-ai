// Типы каталога — зеркало схем бэкенда (backend/app/schemas/catalog.py и app/core/vocab.py).

export type Gender = 'female' | 'male' | 'unisex'
/** Категории одежды: строятся по выкройке на манекене и подбираются по размерной сетке. */
export type ClothingCategory =
  'tshirt' | 'shirt' | 'hoodie' | 'jacket' | 'trousers' | 'jeans' | 'skirt' | 'dress'
/** Обувь и аксессуары: без сетки по обхватам, на манекене — отдельные 3D-модели. */
export type AccessoryCategory = 'shoes' | 'hat' | 'bag' | 'belt' | 'scarf'
export type Category = ClothingCategory | AccessoryCategory
export type Style = 'casual' | 'office' | 'sport' | 'evening' | 'street'
export type Season = 'summer' | 'demi' | 'winter' | 'all'

/** Товар каталога. Фото нет намеренно: показываем свой 3D-рендер и ссылку на магазин. */
export interface Product {
  id: number
  title: string
  store: string
  brand: string
  category: Category
  gender: Gender
  price_kzt: number
  color_name: string
  color_hex: string
  style_tags: Style[]
  season: Season
  product_url: string
  /** Дата последней проверки цены в магазине, ISO: 2026-11-24. */
  collected_at: string
  /**
   * Есть ли вещь в продаже на дату collected_at. Новые рекомендации её не содержат, но в
   * образах, сохранённых раньше, она может остаться. В старых сохранениях поля нет.
   */
  in_stock?: boolean
}

export interface CatalogPage {
  total: number
  items: Product[]
}

export interface CatalogQuery {
  category?: Category
  gender?: Gender
  style?: Style
  max_price?: number
  limit?: number
  offset?: number
}
