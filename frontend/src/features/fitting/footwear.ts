// Обувь к образу. Если в образе есть пара из каталога, манекен обут в неё: вид — по
// названию товара, цвет — цвет товара. Иначе на примерке нейтральная пара без бренда,
// подобранная под вещи: кеды к джинсам и трикотажу, ботинки к пуховику и пальто, балетки
// к платью и юбке, лоферы к классике. Форму обуви строит shoeMesh.ts по стопе тела.
// Чистые функции без three.js.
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

/**
 * Вид пары из каталога по названию: кроссовки и кеды, ботинки и сапоги, лоферы и мужские
 * туфли, балетки. Женские туфли на каблуке и босоножки показываются открытой парой без
 * каблука (как балетки): форму каблука сетка стопы не строит.
 */
export function catalogShoeKind(title: string, gender: 'female' | 'male'): FootwearKind {
  if (/кроссовк|кед/i.test(title)) return 'sneakers'
  if (/ботин|сапог|челси|угг/i.test(title)) return 'boots'
  if (/лофер|мокасин|дерби|оксфорд/i.test(title)) return 'loafers'
  if (/туфл/i.test(title) && gender === 'male') return 'loafers'
  return 'flats'
}

/** Светлый ли цвет: тогда подошва кроссовок светлая, иначе в тон верха. */
function isLight(hex: string): boolean {
  const [r, g, b] = hexToRgb(hex)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.6
}

/** Пара из каталога: форма по виду, цвет верха — цвет товара. */
function catalogFootwear(shoe: FootwearGarment, gender: 'female' | 'male'): FootwearSpec {
  const base = neutralFootwear(catalogShoeKind(shoe.title, gender), gender, false)
  const sole = base.kind === 'sneakers' && isLight(shoe.colorHex) ? '#f8f7f4' : '#24201d'
  const leather = /кож|спилк|замш/i.test(shoe.title)
  return {
    ...base,
    upperHex: shoe.colorHex,
    soleHex: sole,
    upperRoughness: leather ? Math.min(base.upperRoughness, 0.45) : base.upperRoughness,
  }
}

/** Пара к образу: из каталога, если она есть в образе, иначе нейтральная под вещи и пол. */
export function footwearFor(
  garments: readonly FootwearGarment[],
  gender: 'female' | 'male',
): FootwearSpec {
  const shoe = garments.find((garment) => garment.category === 'shoes')
  if (shoe) return catalogFootwear(shoe, gender)
  const clothes = garments.filter((garment) => garment.category !== 'shoes')
  return neutralFootwear(footwearKindFor(clothes), gender, isDarkOutfit(clothes))
}

/** Нейтральная пара вида kind под светлый или тёмный образ и под пол. */
function neutralFootwear(
  kind: FootwearKind,
  gender: 'female' | 'male',
  dark: boolean,
): FootwearSpec {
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
