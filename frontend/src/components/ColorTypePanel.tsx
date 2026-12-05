// Панель цветотипа: появляется там, где цвета нужны для подбора, а не висит в шапке.
// Если цветотип ещё не определён — приглашение пройти его; если определён — короткая
// сводка с палитрой и ссылкой «Изменить».
import { ArrowRight, Palette } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { ColorAnalysis } from '../types/analysis'

/** Оттенки для кружков приглашения: кожа, волосы, глаза. */
const PROMPT_SWATCHES = ['#e3b99a', '#8a6a3a', '#4a6b8a'] as const

/** Сколько цветов палитры показать в сводке. */
const SUMMARY_SWATCHES = 6

interface ColorTypePanelProps {
  /** Сохранённый цветотип; null — ещё не определён. */
  colorType: ColorAnalysis | null
  /** Пояснение, зачем цветотип нужен именно здесь. */
  reason: string
}

/** Приглашение определить цветотип: тёмная панель с кнопкой. */
function ColorTypePrompt({ reason }: { reason: string }) {
  return (
    <aside
      aria-label="Цветотип"
      className="animate-rise flex flex-col gap-5 rounded-lg bg-ink p-6 text-white sm:flex-row sm:items-center sm:justify-between sm:p-7"
    >
      <div className="flex items-start gap-4">
        <span aria-hidden className="mt-1 flex shrink-0">
          {PROMPT_SWATCHES.map((hex, index) => (
            <span
              key={hex}
              className="h-7 w-7 rounded-full ring-2 ring-ink"
              style={{ backgroundColor: hex, marginLeft: index === 0 ? 0 : -8 }}
            />
          ))}
        </span>
        <div className="space-y-1">
          <p className="font-medium">Определите цветотип</p>
          <p className="text-sm leading-relaxed text-white/65">{reason}</p>
        </div>
      </div>
      <Link
        to="/color-type"
        className="group inline-flex shrink-0 items-center justify-center gap-2 rounded-md bg-white px-6 py-3 text-sm font-medium text-ink transition hover:bg-white/85"
      >
        <Palette className="h-4 w-4" strokeWidth={1.7} aria-hidden />
        Определить цветотип
        <ArrowRight
          className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5"
          aria-hidden
        />
      </Link>
    </aside>
  )
}

/** Сводка уже определённого цветотипа: название, палитра и ссылка на изменение. */
function ColorTypeSummary({ colorType }: { colorType: ColorAnalysis }) {
  return (
    <aside
      aria-label="Цветотип"
      className="card flex flex-wrap items-center justify-between gap-4 px-5 py-4"
    >
      <div className="flex items-center gap-4">
        <span aria-hidden className="flex gap-1">
          {colorType.palette_hex.slice(0, SUMMARY_SWATCHES).map((hex) => (
            <span
              key={hex}
              className="h-5 w-5 rounded-sm ring-1 ring-black/10"
              style={{ backgroundColor: hex }}
            />
          ))}
        </span>
        <p className="text-sm">
          <span className="text-stone">Цветотип: </span>
          <span className="font-medium">{colorType.title}</span>
        </p>
      </div>
      <Link to="/color-type" className="link-underline text-sm">
        Изменить
      </Link>
    </aside>
  )
}

/** Панель цветотипа: приглашение, если его нет, иначе сводка. */
export function ColorTypePanel({ colorType, reason }: ColorTypePanelProps) {
  return colorType ? (
    <ColorTypeSummary colorType={colorType} />
  ) : (
    <ColorTypePrompt reason={reason} />
  )
}
