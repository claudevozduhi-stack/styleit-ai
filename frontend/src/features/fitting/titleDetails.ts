// Детали вещи, названные в товаре: застёжка, карманы, резинка в поясе, манжеты внизу брюк,
// контрастная полоса по боку. Каталог хранит только факты, отдельных полей нет, поэтому
// детали узнаются по словам в названии, как ткань и рисунок. Формы деталей общие, без
// узнаваемого дизайна марок: вместо фирменных «трёх полосок» рисуется одна полоса.
import type { Rgb } from '../avatar/loft'
import type { Category } from '../../types/catalog'

/** Застёжка по середине переда: молния во всю длину, короткая молния, пуговицы, кнопки. */
export type Closure = 'none' | 'zip' | 'quarterZip' | 'buttons' | 'snaps'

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

/** Застёжка по названию: у худи без слов о застёжке её нет, у курток — молния. */
function closureFor(category: Category, title: string): Closure {
  if (/кнопк|snap/i.test(title)) return 'snaps'
  if (/пуговиц|button/i.test(title)) return 'buttons'
  // «Свитшот с отложным воротником на молнии» — короткая молния у горловины.
  if (/молни|zip/i.test(title)) return /свитшот|поло|polo/i.test(title) ? 'quarterZip' : 'zip'
  return category === 'jacket' ? 'zip' : 'none'
}

/** Карманы по названию и застёжке. */
function pocketFor(category: Category, title: string, closure: Closure): PocketKind {
  if (/кенгуру|kangaroo/i.test(title)) return 'kangaroo'
  if (category === 'shirt') {
    if (/накладн/i.test(title)) return 'patchPair'
    if (/нагрудн/i.test(title)) return 'chest'
    return 'none'
  }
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
  const elasticWaist = legs && /резинк|эластичн|elastic/i.test(title)
  return {
    closure,
    pocket: pocketFor(category, title, closure),
    elasticWaist,
    drawstring: elasticWaist && /спортив|sport/i.test(title),
    cuffedLegs: legs && /манжет|джоггер|jogger/i.test(title),
    stripe: stripeFor(title),
  }
}
