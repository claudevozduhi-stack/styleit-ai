// Умная замена вещи: кнопка у вещи образа, готовые пожелания и 1–3 варианта от ИИ.
// Запрос уходит только по клику на пожелание, чтобы не тратить токены при открытии страницы.
import { useMutation } from '@tanstack/react-query'
import { Loader2, Replace } from 'lucide-react'
import { useState } from 'react'
import { api } from '../../api/client'
import { getClientId } from '../../storage/localStore'
import type { LookItem } from '../../types/analysis'
import type {
  ReplaceResponse,
  ReplaceScope,
  ReplaceWish,
  ReplacementOption,
} from '../../types/lookAi'
import { formatKzt } from '../capsule/labels'
import { BudgetLine } from './BudgetLine'
import { replaceRequest, type LookAiInput } from './context'
import { WISH_LABELS, formatDiff } from './labels'

interface ReplaceItemPanelProps {
  input: LookAiInput
  item: LookItem
  /** Пользователь выбрал замену и режим: только в образе или во всей капсуле. */
  onApply: (option: ReplacementOption, scope: ReplaceScope) => void
}

const WISHES = Object.keys(WISH_LABELS) as ReplaceWish[]

/** Один предложенный вариант с причиной, ценой и двумя кнопками режима замены. */
function OptionCard({
  option,
  onApply,
}: {
  option: ReplacementOption
  onApply: ReplaceItemPanelProps['onApply']
}) {
  const { product } = option.item
  return (
    <li className="card space-y-3 p-4">
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className="mt-1 h-6 w-6 shrink-0 rounded-sm ring-1 ring-black/10"
          style={{ backgroundColor: product.color_hex }}
        />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">{product.title}</p>
          <p className="text-xs text-stone">
            {product.brand} · размер {option.item.recommended_size} ·{' '}
            <span className="tabular-nums">{formatKzt(product.price_kzt)}</span> (
            {formatDiff(option.price_diff_kzt, formatKzt)})
          </p>
        </div>
      </div>
      <p className="text-sm leading-relaxed text-graphite">{option.reason}</p>
      <p className="text-xs text-stone">
        Образ после замены: <span className="tabular-nums">{formatKzt(option.look_total_kzt)}</span>
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        {(
          [
            ['look_only', 'Только в этом образе', option.look_only],
            ['everywhere', 'Во всей капсуле', option.everywhere],
          ] as const
        ).map(([scope, label, total]) => (
          <button
            key={scope}
            type="button"
            onClick={() => onApply(option, scope)}
            className="chip space-y-1 px-3 py-2.5 text-left text-sm"
          >
            <span className="block font-medium">{label}</span>
            <BudgetLine total={total} />
          </button>
        ))}
      </div>
    </li>
  )
}

/** Результат подбора: пометка про запасной вариант и список замен. */
function ReplaceResult({
  result,
  onApply,
}: {
  result: ReplaceResponse
  onApply: ReplaceItemPanelProps['onApply']
}) {
  return (
    <div className="space-y-3">
      {result.notice && <p className="text-xs text-stone">{result.notice}</p>}
      <ul className="space-y-3">
        {result.options.map((option) => (
          <OptionCard key={option.item.product.id} option={option} onApply={onApply} />
        ))}
      </ul>
    </div>
  )
}

/** Кнопка «Заменить вещь» и подбор замены по выбранному пожеланию. */
export function ReplaceItemPanel({ input, item, onApply }: ReplaceItemPanelProps) {
  const [open, setOpen] = useState(false)
  const [wish, setWish] = useState<ReplaceWish | null>(null)
  const mutation = useMutation({
    mutationFn: (selected: ReplaceWish) =>
      api.replaceItem(replaceRequest(input, item.product.id, selected), getClientId()),
  })

  function pick(selected: ReplaceWish) {
    setWish(selected)
    mutation.mutate(selected)
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="chip inline-flex items-center gap-2 px-3 py-2 text-sm"
      >
        <Replace className="h-4 w-4" strokeWidth={1.6} aria-hidden /> Заменить вещь
      </button>
    )
  }
  return (
    <div className="space-y-3">
      <div
        role="group"
        aria-label={`Пожелание к замене: ${item.product.title}`}
        className="flex flex-wrap gap-2"
      >
        {WISHES.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={wish === value}
            disabled={mutation.isPending}
            onClick={() => pick(value)}
            className="chip px-3 py-2 text-sm disabled:opacity-50"
          >
            {WISH_LABELS[value]}
          </button>
        ))}
      </div>
      {mutation.isPending && (
        <p className="inline-flex items-center gap-2 text-sm text-stone">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Подбираем замену…
        </p>
      )}
      {mutation.error && (
        <p role="alert" className="alert-error">
          Не удалось подобрать замену: {mutation.error.message}
        </p>
      )}
      {mutation.data && <ReplaceResult result={mutation.data} onApply={onApply} />}
    </div>
  )
}
