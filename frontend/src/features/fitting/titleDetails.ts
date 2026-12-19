// Детали вещи, названные в товаре: застёжка, карманы, резинка в поясе, манжеты внизу брюк,
// контрастная полоса по боку. Каталог хранит только факты, отдельных полей нет, поэтому
// детали узнаются по словам в названии, как ткань и рисунок. Формы деталей общие, без
// узнаваемого дизайна марок: вместо фирменных «трёх полосок» рисуется одна полоса.
import type { Rgb } from '../avatar/loft'
import type { Category } from '../../types/catalog'
import { isCardigan } from './neckline'

/**
 * Застёжка по середине переда: молния во всю длину, короткая молния, пуговицы, короткая
 * планка поло на пуговицах, кнопки.
 */
export type Closure =
  'none' | 'zip' | 'quarterZip' | 'buttons' | 'placket' | 'snaps' | 'metalButtons'

/** Карманы: кенгуру, два кармана по бокам от молнии, один нагрудный, два накладных. */
export type PocketKind = 'none' | 'kangaroo' | 'split' | 'chest' | 'patchPair'

/** Где идёт контрастная полоса: по боковому шву (лампас) или по рукаву (кант). */
export type StripePlace = 'side' | 'sleeve'

/** Контрастная полоса: где, какой ширины (см) и какого цвета (null — контраст к ткани). */
export interface SideStripe {
  place: StripePlace
  widthCm: number
  color: Rgb | null
}

/** Детали вещи по названию. */
export interface TitleDetails {
  closure: Closure
  pocket: PocketKind
  /** Резинка в поясе: ткань присобрана под широким поясом. */
  elasticWaist: boolean
  /** Шнурок в поясе на резинке (у спортивных брюк). */
  drawstring: boolean
  /** Трикотажные манжеты внизу штанин (джоггеры), ткань над ними собрана. */
  cuffedLegs: boolean
  stripe: SideStripe | null
}

/** Серый цвет вставок (sRGB). */
const INSERT_GREY: Rgb = [0.62, 0.62, 0.63]

/** Ширина лампаса и канта, см. */
const STRIPE_CM = 2.6
const INSERT_CM = 5
const PIPING_CM = 0.5

/**
 * Поло отдельным словом: «полоска» и «полосатый» тоже начинаются с «поло», поэтому слово
 * не должно продолжаться буквой.
 */
export const POLO_TITLE = /(?<![а-яё])поло(?![а-яё])|polo/i

/** Пальто, тренч и пиджак застёгиваются на пуговицы, а не на молнию. */
const BUTTONED_JACKET = /пальто|тренч|пиджак|жакет|блейзер|coat|trench|blazer/i

/** Деним в названии (как в fabric.ts). */
const DENIM_TITLE = /джинс|деним|denim/i

/**
 * Джинсовая куртка классического кроя: на металлических пуговицах, с двумя нагрудными
 * карманами под клапанами и кокеткой. Бомбер и куртка на молнии из денима — другой крой.
 */
export function isDenimJacket(category: Category, title = ''): boolean {
  return category === 'jacket' && DENIM_TITLE.test(title) && !/бомбер|bomber|молни|zip/i.test(title)
}

/** Короткая молния у горловины: у свитшота, джемпера и «воротника на молнии». */
const SHORT_ZIP = /свитшот|джемпер|свитер|воротник\S*\s+на\s+молни/i

/**
 * Застёжка по названию: у худи без слов о застёжке её нет, у курток — молния, у кардигана,
 * вязаного жакета, пальто и пиджака — пуговицы, у поло — короткая планка.
 */
function closureFor(category: Category, title: string): Closure {
  if (/кнопк|snap/i.test(title)) return 'snaps'
  const zip = /молни|zip/i.test(title)
  if (POLO_TITLE.test(title)) return zip ? 'quarterZip' : 'placket'
  if (/пуговиц|клевант|button|toggle/i.test(title)) return 'buttons'
  // «Свитшот с отложным воротником на молнии» — короткая молния у горловины.
  if (zip) return SHORT_ZIP.test(title) && !isCardigan(category, title) ? 'quarterZip' : 'zip'
  if (isCardigan(category, title) || (category === 'hoodie' && /жакет/i.test(title))) {
    return 'buttons'
  }
  if (isDenimJacket(category, title)) return 'metalButtons'
  if (category === 'jacket') return BUTTONED_JACKET.test(title) ? 'buttons' : 'zip'
  return 'none'
}

/** Карманы по категории, названию и застёжке. */
function pocketFor(category: Category, title: string, closure: Closure): PocketKind {
  if (/кенгуру|kangaroo/i.test(title)) return 'kangaroo'
  if (category === 'shirt') {
    if (/накладн/i.test(title)) return 'patchPair'
    if (/нагрудн/i.test(title)) return 'chest'
    return 'none'
  }
  // Джинсовая куртка — два нагрудных кармана с клапанами, как у рубашки.
  if (isDenimJacket(category, title)) return 'patchPair'
  if (category !== 'hoodie') return 'none'
  // Худи с капюшоном без застёжки — карман-кенгуру; на молнии — два кармана по бокам.
  // Свитшот, кардиган и олимпийка со стойкой без слов о кармане — без накладного кармана.
  if (closure === 'zip' && /капюш|толстовк|hood/i.test(title)) return 'split'
  if (closure === 'none' && /худи|капюш|hood/i.test(title)) return 'kangaroo'
  return 'none'
}

/** Контрастная полоса по названию; «внизу» и «по низу» — не продольная полоса. */
function stripeFor(title: string): SideStripe | null {
  if (/кант/i.test(title)) return { place: 'sleeve', widthCm: PIPING_CM, color: null }
  if (/вставк/i.test(title)) {
    const color = /сер(ы|ой)/i.test(title) ? INSERT_GREY : null
    return { place: 'side', widthCm: INSERT_CM, color }
  }
  if (/лампас|полоск/i.test(title) && !/внизу|по\s+низу|в\s+полоск|полосками\s*$/i.test(title)) {
    return {
      place: /рукав/i.test(title) ? 'sleeve' : 'side',
      widthCm: STRIPE_CM,
      color: null,
    }
  }
  return null
}

/** Детали вещи категории category по названию товара. */
export function titleDetailsFor(category: Category, title = ''): TitleDetails {
  const closure = closureFor(category, title)
  const legs = category === 'trousers' || category === 'jeans'
  // Джоггеры и брюки «с поясом на шнурке» всегда на резинке со шнурком.
  const elasticWaist = legs && /резинк|эластичн|шнур|джоггер|elastic|jogger/i.test(title)
  return {
    closure,
    pocket: pocketFor(category, title, closure),
    elasticWaist,
    drawstring: elasticWaist && /спортив|шнур|джоггер|sport|jogger/i.test(title),
    cuffedLegs: legs && /манжет|джоггер|jogger/i.test(title),
    stripe: stripeFor(title),
  }
}
