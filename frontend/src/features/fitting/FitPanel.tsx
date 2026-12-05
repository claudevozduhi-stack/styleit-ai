// Панель посадки: переключатель размеров, режим раскраски и посадка по зонам.
import type { SizeOption } from '../../types/analysis'
import { FIT_HEX, FIT_LABELS } from './colors'
import type { ColorMode } from './garment'
import { tightWarning } from './strain'

const ZONE_LABELS = { chest: 'Грудь', waist: 'Талия', hips: 'Бёдра', height: 'Рост' } as const

interface FitPanelProps {
  options: SizeOption[]
  recommendedLabel: string
  selected: SizeOption
  onSelect: (option: SizeOption) => void
  colorMode: ColorMode
  onColorModeChange: (mode: ColorMode) => void
}

interface SizeSwitcherProps {
  options: SizeOption[]
  recommendedLabel: string
  selected: SizeOption
  onSelect: (option: SizeOption) => void
  /** Подпись группы для экранных дикторов (в образе — название вещи). */
  label?: string
}

/** Кнопки размеров: рекомендованный отмечен звёздочкой, соседние сравниваются одним нажатием. */
export function SizeSwitcher(props: SizeSwitcherProps) {
  const { options, recommendedLabel, selected, onSelect, label = 'Размер' } = props
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((option) => {
        const active = option.size_label === selected.size_label
        return (
          <button
            key={option.size_label}
            type="button"
            aria-pressed={active}
            onClick={() => onSelect(option)}
            className="chip min-w-14 px-4 py-2.5 text-sm font-medium"
          >
            {option.size_label}
            {option.size_label === recommendedLabel && ' ★'}
          </button>
        )
      })}
    </div>
  )
}

interface ColorModeSwitchProps {
  colorMode: ColorMode
  onColorModeChange: (mode: ColorMode) => void
}

/** Переключатель режима: цвет вещи или карта посадки. */
export function ColorModeSwitch({ colorMode, onColorModeChange }: ColorModeSwitchProps) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 rounded-md border border-line px-4 py-3 text-sm transition-colors hover:border-ink has-focus-visible:outline-2 has-focus-visible:outline-ink">
      Показать посадку цветом
      <input
        type="checkbox"
        checked={colorMode === 'fit'}
        onChange={(event) => onColorModeChange(event.target.checked ? 'fit' : 'product')}
        className="peer sr-only"
      />
      {/* Переключатель-тумблер вместо системного флажка; сам флажок остаётся для доступности. */}
      <span
        aria-hidden
        className="relative h-6 w-11 shrink-0 rounded-full bg-line transition-colors duration-300 peer-checked:bg-ink after:absolute after:top-1 after:left-1 after:h-4 after:w-4 after:rounded-full after:bg-white after:transition-transform after:duration-300 peer-checked:after:translate-x-5"
      />
    </label>
  )
}

/** Таблица посадки выбранного размера по зонам сетки. */
function ZoneTable({ selected }: { selected: SizeOption }) {
  return (
    <ul className="divide-y divide-line border-y border-line text-sm">
      {selected.zones.map((zone) => (
        <li key={zone.zone} className="flex items-center gap-3 py-3">
          <span
            className="inline-block h-3 w-3 shrink-0 rounded-full"
            style={{ backgroundColor: FIT_HEX[zone.fit] }}
            aria-hidden
          />
          <span className="w-14 font-medium">{ZONE_LABELS[zone.zone]}</span>
          <span className="text-stone">
            {zone.body_cm} см, размер {zone.size_min_cm}–{zone.size_max_cm} см —{' '}
            <strong className="text-ink">{FIT_LABELS[zone.fit]}</strong>
          </span>
        </li>
      ))}
    </ul>
  )
}

/** Предупреждение, что выбранный размер мал для мерок; если размер подходит — ничего. */
export function TightWarning({
  selected,
  options,
}: {
  selected: SizeOption
  options: SizeOption[]
}) {
  const text = tightWarning(selected, options)
  if (!text) return null
  return (
    <p
      role="status"
      className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
    >
      ⚠ {text}
    </p>
  )
}

/** Панель рядом с 3D-сценой. */
export function FitPanel(props: FitPanelProps) {
  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <p className="field-label">Размер</p>
        <SizeSwitcher {...props} />
      </div>
      <TightWarning selected={props.selected} options={props.options} />
      <ColorModeSwitch {...props} />
      <ZoneTable selected={props.selected} />
      <p className="text-xs leading-relaxed text-stone">
        Синий — свободно, зелёный — в самый раз, красный — тесно. Посадка рассчитана по размерной
        сетке магазина; 3D-вещь построена по тем же цифрам.
      </p>
    </div>
  )
}
