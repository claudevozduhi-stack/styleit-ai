// Типы ИИ-функций страницы образа: умная замена вещи и разбор образа.
// Совпадают со схемами бэкенда app/schemas/look_ai.py, look_replace.py и look_review.py.
import type {
  BodyType,
  ColorSeason,
  Confidence,
  LookItem,
  MeasurementsApi,
  Occasion,
} from './analysis'
import type { Style } from './catalog'

/** Ответ собран ИИ или, если ИИ недоступен, правилами кода. */
export type AiSource = 'ai' | 'rules'

/** Пожелание к замене: только готовые варианты, свободный текст в ИИ не уходит. */
export type ReplaceWish =
  'similar' | 'cheaper' | 'other_color' | 'other_cut' | 'more_formal' | 'more_relaxed'

/** Где заменить вещь: только в этом образе или во всех образах капсулы. */
export type ReplaceScope = 'look_only' | 'everywhere'

export type ReturnRisk = 'low' | 'medium' | 'high'

/** Вещь образа и выбранный на странице размер. */
export interface LookItemRequest {
  product_id: number
  size_label: string
}

/** Общая часть запросов: образ и параметры капсулы. */
export interface LookContextRequest {
  measurements: MeasurementsApi
  style: Style
  occasion: Occasion
  budget_kzt: number
  palette_hex: string[]
  items: LookItemRequest[]
}

export interface ReplaceRequest extends LookContextRequest {
  replace_product_id: number
  wish: ReplaceWish
  /** ID вещей каждого образа сохранённой капсулы — для пересчёта сметы на сервере. */
  capsule_looks: number[][]
}

export interface ReviewRequest extends LookContextRequest {
  color_season: ColorSeason | null
}

/** Смета капсулы после замены в одном из режимов. */
export interface CapsuleTotal {
  total_kzt: number
  remaining_kzt: number
  over_budget_kzt: number
}

export interface ReplacementOption {
  item: LookItem
  reason: string
  price_diff_kzt: number
  look_total_kzt: number
  look_only: CapsuleTotal
  everywhere: CapsuleTotal
}

export interface ReplaceResponse {
  source: AiSource
  replaced_product_id: number
  look_total_kzt: number
  capsule_total_kzt: number
  budget_kzt: number
  options: ReplacementOption[]
  notice: string | null
}

export interface ReviewItem {
  product_id: number
  title: string
  brand: string
  size_label: string
  recommended_size: string
  confidence: Confidence
  return_risk: ReturnRisk
  verdict: string
  comment: string
}

export interface Harmony {
  rating: 'good' | 'fair' | 'weak'
  colors: string
  silhouettes: string
}

export interface Advice {
  kind: 'styling' | 'savings'
  text: string
}

export interface LookReview {
  source: AiSource
  body_type: BodyType
  body_type_title: string
  fit_summary: string
  items: ReviewItem[]
  harmony: Harmony | null
  advice: Advice[]
  notice: string | null
  disclaimer: string
}

/** Стиль и повод, с которыми собрана капсула: нужны ИИ-функциям страницы образа. */
export interface CapsuleParams {
  style: Style
  occasion: Occasion
}
