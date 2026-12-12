// ИИ-разбор образа: посадка и риск возврата, сочетаемость, советы — карточками.
// Запрос уходит только по кнопке «Разобрать образ с ИИ», а не при каждом открытии страницы.
import { useMutation } from '@tanstack/react-query'
import { Loader2, Sparkles } from 'lucide-react'
import type { ReactNode } from 'react'
import { api } from '../../api/client'
import { getClientId } from '../../storage/localStore'
import type { LookReview, ReturnRisk, ReviewItem } from '../../types/lookAi'
import { reviewRequest, type LookAiInput } from './context'
import { HARMONY_LABELS, RISK_LABELS } from './labels'

const RISK_STYLES: Record<ReturnRisk, string> = {
  low: 'bg-emerald-50 text-emerald-800',
  medium: 'bg-amber-50 text-amber-800',
  high: 'bg-red-50 text-red-800',
}

/** Посадка одной вещи: размер, риск возврата, расчёт по сетке и пояснение ИИ. */
function FitItem({ item }: { item: ReviewItem }) {
  return (
    <li className="space-y-1.5 border-t border-line pt-3 first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium">
          {item.title} · {item.brand} · {item.size_label}
        </p>
        <span className={`rounded-sm px-2 py-0.5 text-xs ${RISK_STYLES[item.return_risk]}`}>
          {RISK_LABELS[item.return_risk]}
        </span>
      </div>
      <p className="text-xs text-stone">{item.verdict}</p>
      {item.comment && <p className="text-sm leading-relaxed text-graphite">{item.comment}</p>}
    </li>
  )
}

/** Карточка раздела разбора. */
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="card space-y-3 p-4">
      <h3 className="field-label">{title}</h3>
      {children}
    </section>
  )
}

/** Разбор целиком: посадка всегда, сочетаемость и советы — если ответил ИИ. */
export function ReviewResult({ review }: { review: LookReview }) {
  return (
    <div className="space-y-3">
      {review.notice && <p className="text-xs text-stone">{review.notice}</p>}
      <Section title="Посадка и риск возврата">
        <p className="text-sm leading-relaxed">{review.fit_summary}</p>
        <ul className="space-y-3">
          {review.items.map((item) => (
            <FitItem key={item.product_id} item={item} />
          ))}
        </ul>
      </Section>
      {review.harmony && (
        <Section title={`Сочетаемость · ${HARMONY_LABELS[review.harmony.rating]}`}>
          <p className="text-sm leading-relaxed">{review.harmony.colors}</p>
          <p className="text-sm leading-relaxed">{review.harmony.silhouettes}</p>
        </Section>
      )}
      {review.advice.length > 0 && (
        <Section title="Советы">
          <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed">
            {review.advice.map((advice) => (
              <li key={advice.text}>
                <span className="font-medium">
                  {advice.kind === 'savings' ? 'Экономия: ' : 'Стилизация: '}
                </span>
                {advice.text}
              </li>
            ))}
          </ul>
        </Section>
      )}
      <p className="text-xs text-stone">{review.disclaimer}</p>
    </div>
  )
}

/** Кнопка «Разобрать образ с ИИ» и результат разбора. */
export function LookReviewPanel({ input }: { input: LookAiInput }) {
  const mutation = useMutation({
    mutationFn: () => api.reviewLook(reviewRequest(input), getClientId()),
  })
  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={() => mutation.mutate()}
        disabled={mutation.isPending}
        className="btn-outline w-full"
      >
        {mutation.isPending ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
        ) : (
          <Sparkles className="h-4 w-4" strokeWidth={1.6} aria-hidden />
        )}
        {mutation.data ? 'Разобрать заново' : 'Разобрать образ с ИИ'}
      </button>
      {mutation.error && (
        <p role="alert" className="alert-error">
          Не удалось разобрать образ: {mutation.error.message}
        </p>
      )}
      {mutation.data && <ReviewResult review={mutation.data} />}
    </div>
  )
}
