// Русские подписи ИИ-замены и разбора образа.
import type { Harmony, ReplaceWish, ReturnRisk } from '../../types/lookAi'

/** Готовые пожелания к замене в порядке показа. */
export const WISH_LABELS: Record<ReplaceWish, string> = {
  similar: 'Другой вариант под этот образ',
  cheaper: 'Дешевле',
  other_color: 'Другой цвет',
  other_cut: 'Другой фасон',
  more_formal: 'Строже',
  more_relaxed: 'Проще',
}

export const RISK_LABELS: Record<ReturnRisk, string> = {
  low: 'Риск возврата низкий',
  medium: 'Риск возврата средний',
  high: 'Риск возврата высокий',
}

export const HARMONY_LABELS: Record<Harmony['rating'], string> = {
  good: 'Хорошо сочетается',
  fair: 'Сочетается неплохо',
  weak: 'Сочетается слабо',
}

/** Разница цены со знаком: «+3 000 ₸», «−1 500 ₸», «та же цена». */
export function formatDiff(value: number, format: (kzt: number) => string): string {
  if (value === 0) return 'та же цена'
  return `${value > 0 ? '+' : '−'}${format(Math.abs(value))}`
}
