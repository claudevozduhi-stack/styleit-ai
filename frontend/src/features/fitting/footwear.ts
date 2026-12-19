// Обувь к образу. Если в образе есть пара из каталога, манекен обут в неё: вид — по
// названию товара (кроссовки, туфли, балетки, босоножки), цвет — цвет товара. Иначе на
// манекене нейтральная пара без бренда, подобранная под вещи: кеды к джинсам и трикотажу,
// ботинки к пуховику и пальто, балетки к платью и юбке, лоферы к классике. Форму обуви
// строит shoeMesh.ts по стопе тела. Чистые функции без three.js.
import type { Category } from '../../types/catalog'
import type { SceneAccessory } from './accessories/accessoryKinds'
import { hexToRgb } from './colors'

/**
 * Вид обуви. Туфли и босоножки на каблуке («pumps», «sandals») показываются без подъёма
 * пятки: поза манекена неизменна, стопа стоит на полу.
 */
export type FootwearKind = 'sneakers' | 'boots' | 'flats' | 'loafers' | 'pumps' | 'sandals'

/** Виды нейтральной пары, которую код подбирает к образу без обуви из каталога. */
export type NeutralFootwearKind = Exclude<FootwearKind, 'pumps' | 'sandals'>

/** Вещь образа, по которой выбирается обувь. */
export interface FootwearGarment {
  category: Category
  title: string
  colorHex: string
}

/** Как выглядит пара: высота верха, видимая подошва, голенище, цвета и блеск верха. */
export interface FootwearSpec {
  kind: FootwearKind
  /** Верх закрывает стопу до этой высоты, в долях высоты щиколотки над полом. */
  upperShare: number
  /** Видимый край подошвы, см. */
  soleCm: number
  /** Голенище выше щиколотки, см (0 — без голенища). */
  shaftCm: number
  upperHex: string
  soleHex: string
  /** Шероховатость верха: кожа блестит, текстиль кед матовый. */
  upperRoughness: number
}

/** Верхняя одежда для холода: к ней ботинки. */
const WINTER_OUTERWEAR = /пуховик|пальто|парк[аи]|дублён|дублен|шуб|утеплён|утеплен|стёган|стеган/i
/** Классика: пиджак, костюм, жакет. */
const TAILORED = /пиджак|костюм|блейзер|жакет/i
/** Спортивные и повседневные низы, к которым лоферы не подходят. */
const SPORTY = /спортив|джоггер|карго|трикотаж/i

/**
 * Балетки к светлому образу: тёплый серо-коричневый (тауп). Телесный цвет на светлой коже
 * сливается со стопой, и манекен выглядит босым.
 */
const FLATS_TAUPE_HEX = '#6e5a4e'

/** Тёмный ли образ: средняя яркость цветов вещей ниже середины. */
export function isDarkOutfit(garments: readonly FootwearGarment[]): boolean {
  if (garments.length === 0) return false
  const lightness = garments.map((garment) => {
    const [r, g, b] = hexToRgb(garment.colorHex)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  })
  return lightness.reduce((sum, value) => sum + value, 0) / lightness.length < 0.4
}

/** Вид обуви по вещам образа: верхняя одежда важнее, затем платье или юбка, затем классика. */
export function footwearKindFor(garments: readonly FootwearGarment[]): NeutralFootwearKind {
  const has = (category: Category) => garments.some((garment) => garment.category === category)
  const titled = (pattern: RegExp, category?: Category) =>
    garments.some(
      (garment) => (!category || garment.category === category) && pattern.test(garment.title),
    )
  if (titled(WINTER_OUTERWEAR, 'jacket')) return 'boots'
  if (has('dress') || has('skirt')) return 'flats'
  if (titled(TAILORED, 'jacket')) return 'loafers'
  // Рубашка с брюками (не джинсы и не спортивные) — тоже классика.
  const classicTrousers = garments.some(
    (garment) => garment.category === 'trousers' && !SPORTY.test(garment.title),
  )
  if (has('shirt') && classicTrousers) return 'loafers'
  return 'sneakers'
}

/** Пара к образу: вид, цвета под светлый или тёмный образ и под пол. */
export function footwearFor(
  garments: readonly FootwearGarment[],
  gender: 'female' | 'male',
): FootwearSpec {
  const kind = footwearKindFor(garments)
  const dark = isDarkOutfit(garments)
  switch (kind) {
    case 'boots':
      return {
        kind,
        upperShare: 1.15,
        soleCm: 2.4,
        shaftCm: 12,
        upperHex: dark ? '#1f1d1c' : '#4a3326',
        soleHex: '#24201d',
        upperRoughness: 0.45,
      }
    case 'flats':
      return {
        kind,
        upperShare: 0.42,
        soleCm: 0.8,
        shaftCm: 0,
        upperHex: dark ? '#1f1d1c' : FLATS_TAUPE_HEX,
        soleHex: '#3a2f2a',
        upperRoughness: 0.4,
      }
    case 'loafers':
      return {
        kind,
        upperShare: 0.62,
        soleCm: 1.6,
        shaftCm: 0,
        upperHex: gender === 'male' && !dark ? '#3b2a20' : '#1f1d1c',
        soleHex: '#241d19',
        upperRoughness: 0.38,
      }
    case 'sneakers':
      return {
        kind,
        upperShare: 1.1,
        soleCm: 2.6,
        shaftCm: 0,
        upperHex: '#eeece8',
        soleHex: '#f8f7f4',
        upperRoughness: 0.75,
      }
  }
}

/** Вид пары из каталога по названию товара. */
export function catalogFootwearKind(title: string): FootwearKind {
  if (/кроссовк|кеды|кед\b/i.test(title)) return 'sneakers'
  if (/ботин|сапог|челси/i.test(title)) return 'boots'
  if (/балетк/i.test(title)) return 'flats'
  if (/босоножк|сандал/i.test(title)) return 'sandals'
  if (/каблук/i.test(title)) return 'pumps'
  return 'loafers'
}

/** Темнее цвета на долю amount: подошва кожаной пары темнее верха. */
function darker(hex: string, amount: number): string {
  const [r, g, b] = hexToRgb(hex).map((channel) => Math.round(channel * (1 - amount) * 255))
  return `#${[r, g, b].map((channel) => (channel ?? 0).toString(16).padStart(2, '0')).join('')}`
}

/**
 * Пара из каталога: высота верха и подошвы — по виду обуви, цвет верха — цвет товара.
 * Кроссовки на светлой резиновой подошве, кожаная обувь — на тёмной.
 */
export function catalogFootwear(shoe: Pick<SceneAccessory, 'title' | 'colorHex'>): FootwearSpec {
  const kind = catalogFootwearKind(shoe.title)
  const upperHex = shoe.colorHex
  const suede = /спилк|замш|бархат/i.test(shoe.title)
  const leatherRoughness = suede ? 0.85 : 0.38
  switch (kind) {
    case 'sneakers':
      return {
        kind,
        upperShare: 1.1,
        soleCm: 2.6,
        shaftCm: 0,
        upperHex,
        soleHex: '#f4f2ee',
        upperRoughness: suede ? 0.85 : 0.6,
      }
    case 'boots':
      return {
        kind,
        upperShare: 1.15,
        soleCm: 2.4,
        shaftCm: 12,
        upperHex,
        soleHex: '#24201d',
        upperRoughness: leatherRoughness,
      }
    case 'flats':
    case 'pumps':
      return {
        kind,
        upperShare: kind === 'pumps' ? 0.45 : 0.42,
        soleCm: 0.7,
        shaftCm: 0,
        upperHex,
        soleHex: darker(upperHex, 0.35),
        upperRoughness: leatherRoughness,
      }
    case 'sandals':
      return {
        kind,
        upperShare: 0.3,
        soleCm: 0.7,
        shaftCm: 0,
        upperHex,
        soleHex: darker(upperHex, 0.35),
        upperRoughness: leatherRoughness,
      }
    case 'loafers':
      return {
        kind,
        upperShare: 0.66,
        soleCm: 1.6,
        shaftCm: 0,
        upperHex,
        soleHex: '#241d19',
        upperRoughness: leatherRoughness,
      }
  }
}
