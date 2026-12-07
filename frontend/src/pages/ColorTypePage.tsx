// Анкета цветотипа: подтон и цвета кожи, волос, глаз выбираются из образцов.
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import { PageHeader } from '../components/PageHeader'
import { Swatch } from '../components/Swatch'
import { UNDERTONE_LABELS } from '../features/capsule/labels'
import { loadColorType, saveColorType, saveHairColor } from '../storage/localStore'
import type { ColorAnalysis, Undertone } from '../types/analysis'

interface Option {
  hex: string
  label: string
}

const SKIN: Option[] = [
  { hex: '#f6e0d3', label: 'Очень светлая' },
  { hex: '#f1d3c2', label: 'Светлая' },
  { hex: '#e3b99a', label: 'Светло-средняя' },
  { hex: '#c68c63', label: 'Средняя' },
  { hex: '#9a6440', label: 'Смуглая' },
  { hex: '#5e3b26', label: 'Тёмная' },
]
const HAIR: Option[] = [
  { hex: '#efd9a7', label: 'Светлый блонд' },
  { hex: '#d8b26e', label: 'Блонд' },
  { hex: '#a8774a', label: 'Русый' },
  { hex: '#b5532d', label: 'Рыжий' },
  { hex: '#5a3a22', label: 'Каштановый' },
  { hex: '#2e211a', label: 'Тёмно-каштановый' },
  { hex: '#1b1612', label: 'Чёрный' },
  { hex: '#bfbfbf', label: 'Седой' },
]
const EYES: Option[] = [
  { hex: '#4a6b8a', label: 'Голубые / серые' },
  { hex: '#5f7a4a', label: 'Зелёные' },
  { hex: '#8a6a3a', label: 'Ореховые' },
  { hex: '#5a3a22', label: 'Карие' },
  { hex: '#2b1d14', label: 'Тёмно-карие' },
]
const UNDERTONES: Undertone[] = ['warm', 'cool', 'neutral']

/** Ряд образцов цвета с выбором одного. */
function SwatchRow(props: {
  title: string
  options: Option[]
  value: string
  onChange: (hex: string) => void
}) {
  return (
    <fieldset className="space-y-4 border-t border-line pt-7">
      <legend className="field-label float-left mb-4 w-full">{props.title}</legend>
      <div className="clear-left flex flex-wrap gap-4">
        {props.options.map((option) => (
          <Swatch
            key={option.hex}
            color={option.hex}
            label={option.label}
            selected={props.value === option.hex}
            onClick={() => props.onChange(option.hex)}
          />
        ))}
      </div>
    </fieldset>
  )
}

/** Страница цветотипа. Фото не требуется. */
export function ColorTypePage() {
  const [undertone, setUndertone] = useState<Undertone>('neutral')
  const [skin, setSkin] = useState(SKIN[1].hex)
  const [hair, setHair] = useState(HAIR[4].hex)
  const [eyes, setEyes] = useState(EYES[3].hex)
  const [result, setResult] = useState<ColorAnalysis | null>(() => loadColorType())

  const mutation = useMutation({
    mutationFn: () => api.colorType({ undertone, skin_hex: skin, hair_hex: hair, eye_hex: eyes }),
    onSuccess: (data) => {
      saveColorType(data)
      // Цвет волос из анкеты красит волосы 3D-фигуры (только в этом браузере).
      saveHairColor(hair)
      setResult(data)
    },
  })

  return (
    <section>
      <PageHeader eyebrow="Шаг 02 · Цветотип" title="Цветотип">
        <p>Выберите ближайшие оттенки. Фото не нужно, ответы хранятся только в этом браузере.</p>
      </PageHeader>
      <div className="grid gap-12 lg:grid-cols-[1fr_minmax(0,420px)]">
        <div className="space-y-8">
          <fieldset>
            <legend className="field-label mb-4">
              Какого цвета вены на запястье при дневном свете?
            </legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {UNDERTONES.map((option) => (
                <label
                  key={option}
                  className={`flex cursor-pointer items-center gap-3 rounded-md border px-4 py-3 text-sm transition-colors duration-200 has-focus-visible:outline-2 has-focus-visible:outline-ink ${
                    undertone === option
                      ? 'border-ink bg-ink text-white'
                      : 'border-line hover:border-ink'
                  }`}
                >
                  <input
                    type="radio"
                    name="undertone"
                    checked={undertone === option}
                    onChange={() => setUndertone(option)}
                    className="sr-only"
                  />
                  {UNDERTONE_LABELS[option]}
                </label>
              ))}
            </div>
          </fieldset>
          <SwatchRow title="Кожа" options={SKIN} value={skin} onChange={setSkin} />
          <SwatchRow
            title="Волосы (натуральный цвет)"
            options={HAIR}
            value={hair}
            onChange={setHair}
          />
          <SwatchRow title="Глаза" options={EYES} value={eyes} onChange={setEyes} />
          <div className="space-y-4 border-t border-line pt-8">
            <button
              type="button"
              onClick={() => mutation.mutate()}
              disabled={mutation.isPending}
              className="btn-primary"
            >
              {mutation.isPending ? 'Определяем…' : 'Определить цветотип'}
            </button>
            {mutation.isError && (
              <p role="alert" className="alert-error">
                {mutation.error.message}
              </p>
            )}
          </div>
        </div>
        {result && (
          <aside className="animate-rise h-fit space-y-6 rounded-lg bg-ink p-8 text-white lg:sticky lg:top-24">
            <p className="text-[11px] tracking-[0.22em] text-white/50 uppercase">Ваш цветотип</p>
            <h2 className="text-3xl font-semibold tracking-[-0.03em]">{result.title}</h2>
            <p className="text-sm leading-relaxed text-white/70">{result.explanation}</p>
            <div className="grid grid-cols-6 gap-1.5" aria-label="Ваша палитра">
              {result.palette_hex.map((hex) => (
                <span
                  key={hex}
                  title={hex}
                  aria-label={hex}
                  className="aspect-square rounded-sm ring-1 ring-white/10"
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
            <Link
              to="/style"
              className="inline-flex w-full items-center justify-center rounded-md bg-white px-6 py-3.5 text-sm font-medium text-ink transition hover:bg-white/85"
            >
              Дальше: стиль и бюджет
            </Link>
          </aside>
        )}
      </div>
    </section>
  )
}
