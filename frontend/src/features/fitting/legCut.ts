// Крой штанины по названию товара: облегающие, прямые, широкие, зауженные к манжете брюки,
// свободные (карго, relaxed), клёш от колена и брюки-баллоны (объём у колена, сужение к низу).
// Штанина не повторяет икру и щиколотку, как лосины: ниже бедра она расширяется до
// ширины кроя и висит почти отвесно. Запас по зонам из размерной сетки (бёдра) не меняется:
// крой только добавляет ткань ниже бедра, где мерок нет. Чистые функции без three.js.
import type { Category } from '../../types/catalog'
import type { Section } from '../avatar/sections'

/** Крой штанины. */
export type LegCut = 'skinny' | 'straight' | 'relaxed' | 'wide' | 'tapered' | 'flare' | 'balloon'

/**
 * Обхват штанины по крою в долях обхвата бедра: под шагом, у колена и у низа. Прямые брюки сходят к
 * колену и дальше идут почти ровно, широкие висят от бедра отвесно, зауженные свободны у
 * колена и собраны манжетой у щиколотки. Даже узкие (скинни) не повторяют колено и икру,
 * как лосины: ткань идёт от колена к щиколотке ровным узким конусом. Клёш облегает бедро и колено и расходится к низу;
 * баллоны пышные у колена (бочка) и сужаются к щиколотке.
 */
const CUT_SHARES: Record<LegCut, { top: number; knee: number; hem: number }> = {
  skinny: { top: 0.84, knee: 0.64, hem: 0.48 },
  straight: { top: 0.9, knee: 0.78, hem: 0.7 },
  relaxed: { top: 1.0, knee: 0.92, hem: 0.84 },
  wide: { top: 1.08, knee: 1.05, hem: 1.05 },
  tapered: { top: 0.96, knee: 0.78, hem: 0.5 },
  flare: { top: 0.88, knee: 0.7, hem: 1.12 },
  balloon: { top: 1.06, knee: 1.12, hem: 0.62 },
}

/** Зазор между внутренними сторонами широких штанин и серединой тела, см. */
const MIDLINE_GAP_CM = 0.8
/** Насколько круглее становится сечение, когда ткань отходит от ноги (0 — форма ноги). */
const MAX_ROUNDNESS = 0.85
/** Складки широкой штанины глубже: на каждые 10 см лишнего обхвата — плюс столько. */
const FOLD_BOOST_PER_10CM = 0.6
const MAX_FOLD_BOOST = 2.5

/** Крой штанины по категории и названию; у вещей без штанин — облегающий (не влияет). */
export function legCutFor(category: Category, title = ''): LegCut {
  if (category !== 'trousers' && category !== 'jeans') return 'skinny'
  // Сначала особые силуэты: «расклешённые» содержат «клеш», «баллоны» бывают «свободными».
  if (/клёш|клеш|flare|bootcut/i.test(title)) return 'flare'
  if (/баллон|шаровар|barrel|balloon/i.test(title)) return 'balloon'
  if (/широк|свободн|палаццо|кюлот|wide|baggy|oversize/i.test(title)) return 'wide'
  if (/манжет|джоггер|jogger/i.test(title)) return 'tapered'
  // «В узкую полоску» — про рисунок ткани, а не про крой.
  if (/скинни|облега|узк(?!\S*\s+полоск)|заужен|лосин|леггин|skinny|slim|tapered/i.test(title)) {
    return 'skinny'
  }
  // Карго и «свободная посадка» (relaxed) — шире прямых, но не широкие.
  if (/карго|cargo|relaxed/i.test(title)) return 'relaxed'
  return 'straight'
}

/** Обхваты ноги, по которым строится крой: бедро у шага, колено, щиколотка и их высоты. */
export interface LegReference {
  thighY: number
  thighGirth: number
  kneeY: number
  ankleY: number
}

/**
 * Наименьший обхват штанины на высоте y по крою, см (0 — без ограничения). Между бедром
 * и коленом и между коленом и низом — линейно; выше бедра крой ничего не добавляет.
 */
export function cutGirthAt(cut: LegCut, reference: LegReference, y: number): number {
  const shares = CUT_SHARES[cut]
  const { thighY, thighGirth, kneeY, ankleY } = reference
  const knee = shares.knee * thighGirth
  // Выше бедра штанину закрывает туловищная часть брюк.
  if (y >= thighY) return 0
  if (y >= kneeY) {
    const t = (thighY - y) / (thighY - kneeY)
    const top = shares.top * thighGirth
    return top + (knee - top) * t
  }
  const t = Math.min(Math.max((kneeY - y) / (kneeY - ankleY), 0), 1)
  return knee + (shares.hem * thighGirth - knee) * t
}

/** Результат расширения: сечение под ткань и во сколько раз глубже складки. */
export interface WidenedLeg {
  section: Section
  foldBoost: number
}

/**
 * Сечение ноги, расширенное до обхвата targetGirth (с учётом запаса easeCm, который
 * добавится позже). Форма становится круглее, внутренняя сторона не заходит за середину
 * тела. Если нога с запасом уже шире кроя — сечение без изменений.
 */
export function widenLegSection(section: Section, targetGirth: number, easeCm: number): WidenedLeg {
  const extra = targetGirth - (section.girth + easeCm)
  const radii = section.radii
  if (extra <= 0 || !radii || radii.length === 0) return { section, foldBoost: 1 }
  const mean = radii.reduce((sum, radius) => sum + radius, 0) / radii.length
  const roundness = Math.min(extra / section.girth, 1) * MAX_ROUNDNESS
  const scale = (section.girth + extra) / section.girth
  const side = Math.sign(section.centerX) || 1
  const widened = radii.map((radius, k) => {
    const shaped = (mean + (radius - mean) * (1 - roundness)) * scale
    const angle = (2 * Math.PI * k) / radii.length
    // Направление к середине тела: внутренняя сторона штанины не пересекает соседнюю.
    const inward = -Math.cos(angle) * side
    if (inward <= 0) return Math.max(shaped, radius)
    const limit = (Math.abs(section.centerX) - MIDLINE_GAP_CM) / inward
    return Math.max(Math.min(shaped, limit), radius)
  })
  const girth = section.girth + extra
  const foldBoost = Math.min(1 + (extra / 10) * FOLD_BOOST_PER_10CM, MAX_FOLD_BOOST)
  return { section: { ...section, girth, radii: widened }, foldBoost }
}
