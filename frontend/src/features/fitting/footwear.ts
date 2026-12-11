// Обувь к образу. В каталоге обуви нет, поэтому на примерке манекен обут в нейтральную
// пару без бренда, подобранную под вещи: кеды к джинсам и трикотажу, ботинки к пуховику и
// пальто, балетки к платью и юбке, лоферы к классике. Форму обуви строит shoeMesh.ts по
// стопе тела. Чистые функции без three.js.
import type { Category } from '../../types/catalog'
import { hexToRgb } from './colors'

/** Вид обуви. */
export type FootwearKind = 'sneakers' | 'boots' | 'flats' | 'loafers'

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
export function footwearKindFor(garments: readonly FootwearGarment[]): FootwearKind {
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
