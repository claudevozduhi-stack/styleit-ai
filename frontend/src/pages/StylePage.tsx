// Выбор стиля, повода и бюджета и запуск ИИ-стилиста.
import { useMutation } from '@tanstack/react-query'
import { ChevronDown, Loader2 } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, toApiMeasurements } from '../api/client'
import { ColorTypePanel } from '../components/ColorTypePanel'
import { EmptyState, PageHeader } from '../components/PageHeader'
import { OCCASION_LABELS, STYLE_LABELS } from '../features/capsule/labels'
import { ServerWakeNotice } from '../features/server/ServerWakeNotice'
import {
  getClientId,
  loadColorType,
  loadMeasurements,
  saveCapsule,
  saveCapsuleParams,
} from '../storage/localStore'
import type { Occasion } from '../types/analysis'
import type { Style } from '../types/catalog'

const BUDGET_MIN = 5_000
const BUDGET_MAX = 2_000_000

/** Страница параметров капсулы. Без мерок отправляет заполнить их. */
export function StylePage() {
  const navigate = useNavigate()
  const measurements = loadMeasurements()
  const colorType = loadColorType()
  const [style, setStyle] = useState<Style>('casual')
  const [occasion, setOccasion] = useState<Occasion>('everyday')
  const [budget, setBudget] = useState('60000')
  const [budgetError, setBudgetError] = useState<string | null>(null)

  const mutation = useMutation({
    mutationFn: (budgetKzt: number) =>
      api.capsule(
        {
          measurements: toApiMeasurements(measurements!),
          style,
          occasion,
          budget_kzt: budgetKzt,
          palette_hex: colorType?.palette_hex ?? [],
        },
        getClientId(),
      ),
    onSuccess: (capsule) => {
      saveCapsule(capsule)
      saveCapsuleParams({ style, occasion })
      navigate('/capsule')
    },
  })

  if (!measurements) {
    return (
      <EmptyState>
        Сначала{' '}
        <Link to="/measurements" className="link-underline">
          введите мерки
        </Link>
        .
      </EmptyState>
    )
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const value = Number(budget.replace(/\s/g, ''))
    if (!Number.isInteger(value) || value < BUDGET_MIN || value > BUDGET_MAX) {
      setBudgetError(`Бюджет — целое число от ${BUDGET_MIN} до ${BUDGET_MAX} ₸`)
      return
    }
    setBudgetError(null)
    mutation.mutate(value)
  }

  return (
    <section>
      <PageHeader eyebrow="Шаг 03 · Стиль" title="Стиль, повод и бюджет" />
      <form onSubmit={handleSubmit} noValidate className="max-w-3xl space-y-8">
        {/* Здесь цвета нужны для подбора: без цветотипа — приглашение, с ним — сводка палитры. */}
        <ColorTypePanel
          colorType={colorType}
          reason="ИИ подберёт капсулу в цветах, которые вам идут. Без цветотипа цвета будут нейтральными."
        />
        <div className="grid gap-x-6 gap-y-7 sm:grid-cols-2">
          <SelectField label="Стиль" value={style} onChange={(v) => setStyle(v as Style)}>
            {Object.entries(STYLE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </SelectField>
          <SelectField label="Повод" value={occasion} onChange={(v) => setOccasion(v as Occasion)}>
            {Object.entries(OCCASION_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </SelectField>
        </div>
        <label className="block">
          <span className="field-label">Бюджет на капсулу, ₸</span>
          <input
            inputMode="numeric"
            value={budget}
            onChange={(e) => setBudget(e.target.value)}
            aria-invalid={budgetError !== null}
            className="field text-2xl font-medium tracking-[-0.02em] tabular-nums"
          />
          {budgetError && <span className="mt-1 block text-sm text-red-600">{budgetError}</span>}
        </label>
        <div className="space-y-4 border-t border-line pt-8">
          <button type="submit" disabled={mutation.isPending} className="btn-primary">
            {mutation.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            {mutation.isPending ? 'ИИ подбирает образы…' : 'Собрать капсулу'}
          </button>
          <ServerWakeNotice />
          {mutation.isError && (
            <p role="alert" className="alert-error">
              {mutation.error.message}
            </p>
          )}
        </div>
      </form>
    </section>
  )
}

/** Список выбора в общем стиле: без системной стрелки, со своей иконкой. */
function SelectField(props: {
  label: string
  value: string
  onChange: (value: string) => void
  children: ReactNode
}) {
  return (
    <label className="block">
      <span className="field-label">{props.label}</span>
      <span className="relative block">
        <select
          value={props.value}
          onChange={(e) => props.onChange(e.target.value)}
          className="field cursor-pointer appearance-none pr-10"
        >
          {props.children}
        </select>
        <ChevronDown
          className="pointer-events-none absolute top-1/2 right-4 mt-1 h-4 w-4 -translate-y-1/2 text-stone"
          aria-hidden
        />
      </span>
    </label>
  )
}
