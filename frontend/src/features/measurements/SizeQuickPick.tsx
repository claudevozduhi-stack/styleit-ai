// Блок «Быстрый старт»: выбор фигуры и привычного размера одежды над полями мерок.
import type { BodyGender } from '../../types/body'
import { SIZE_LABELS, SIZE_PRESETS, type SizeLabel } from './sizePresets'

interface SizeQuickPickProps {
  gender: BodyGender
  selectedSize: SizeLabel | null
  onGenderChange: (gender: BodyGender) => void
  onSizeSelect: (size: SizeLabel) => void
}

/** Переключатель фигуры и кнопки размеров XS–XXL с российским эквивалентом. */
export function SizeQuickPick({
  gender,
  selectedSize,
  onGenderChange,
  onSizeSelect,
}: SizeQuickPickProps) {
  return (
    <div className="card space-y-7 bg-mist/60 p-6 sm:p-8">
      <fieldset>
        <legend className="field-label mb-3">Фигура</legend>
        <div className="inline-flex rounded-md border border-line bg-white p-1">
          {(['female', 'male'] as const).map((option) => (
            <label
              key={option}
              className={`cursor-pointer rounded-[5px] px-5 py-2 text-sm transition-colors duration-200 has-focus-visible:outline-2 has-focus-visible:outline-ink ${
                gender === option ? 'bg-ink text-white' : 'text-stone hover:text-ink'
              }`}
            >
              <input
                type="radio"
                name="gender"
                value={option}
                checked={gender === option}
                onChange={() => onGenderChange(option)}
                className="sr-only"
              />
              {option === 'female' ? 'Женская' : 'Мужская'}
            </label>
          ))}
        </div>
      </fieldset>
      <div role="group" aria-labelledby="size-quick-pick-title">
        <p id="size-quick-pick-title" className="field-label">
          Ваш обычный размер
        </p>
        <p className="mt-1 mb-4 text-sm text-stone">
          Заполним обхваты типичными значениями, их можно поправить.
        </p>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {SIZE_LABELS.map((size) => (
            <button
              key={size}
              type="button"
              aria-pressed={selectedSize === size}
              onClick={() => onSizeSelect(size)}
              className="chip px-2 py-3 text-center"
            >
              <span className="block font-semibold">{size}</span>
              <span className="block text-[11px] opacity-60">
                RU {SIZE_PRESETS[gender][size].ruLabel}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
