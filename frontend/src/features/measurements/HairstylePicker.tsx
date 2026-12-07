// Каталог причёсок на странице мерок: карточки с силуэтом причёски для выбранной фигуры.
// Выбор сразу сохраняется в браузере и появляется на 3D-фигуре в примерочной.
import { Link } from 'react-router-dom'
import { hairStylesFor, type HairStyleId } from '../avatar/hairStyles'
import type { BodyGender } from '../../types/body'

/**
 * Силуэты причёсок 48 × 48: волосы сзади головы (back) рисуются до головы, спереди
 * (front) — поверх. Голова — круг в (24, 21), плечи — дуга внизу.
 */
const ICONS: Record<HairStyleId, { back?: string; front?: string }> = {
  bald: {},
  buzz: {
    front: 'M15.6 19.5 Q16 12.4 24 12.4 Q32 12.4 32.4 19.5 Q28 15.6 24 15.6 Q20 15.6 15.6 19.5Z',
  },
  classic: { front: 'M15 21 Q14.4 10.6 24 10.6 Q33.6 10.6 33 21 Q31 15 24.5 15.2 Q18 14.8 15 21Z' },
  'men-medium': {
    front:
      'M14.6 25 Q13.4 9.6 24 9.6 Q34.6 9.6 33.4 25 L31.6 24 Q31.2 15.6 24 15.4 Q17 15.6 16.4 24Z',
  },
  'men-wavy': {
    front:
      'M14.8 23 Q13.6 10 24 9.8 Q34.4 10 33.2 23 Q32 20 31.4 17.6 Q29 15 27 16.4 Q24 14.4 21 16.4 Q19 15 16.6 17.6 Q16 20 14.8 23Z',
  },
  'men-curly': {
    front:
      'M14.6 22 Q12 18 14.6 15 Q14 10.4 19 10.6 Q21.6 7.8 25 9.6 Q29 8 31 11 Q35.6 12.6 33.6 17 Q35 20 33.4 22 Q31.6 16.4 24 16.2 Q16.6 16.4 14.6 22Z',
  },
  pixie: {
    front:
      'M15 22.6 Q13.8 10 24 10.2 Q34.2 10 33 21 Q30.4 15.4 26 15.6 Q21 15.6 18.4 19.6 Q16.6 20 15 22.6Z',
  },
  bob: {
    back: 'M14.2 21 Q13.6 9.8 24 9.8 Q34.4 9.8 33.8 21 L34 30.6 Q24 32.6 14 30.6Z',
    front: 'M15.4 26 Q14.6 13.2 24 14.6 Q33.4 13.2 32.6 26 Q31.4 17.6 24 17.4 Q16.6 17.6 15.4 26Z',
  },
  medium: {
    back: 'M14.2 21 Q13.6 9.8 24 9.8 Q34.4 9.8 33.8 21 L35.6 38 Q24 39.6 12.4 38Z',
    front: 'M15.4 28 Q14.6 13.2 24 14.6 Q33.4 13.2 32.6 28 Q31.4 17.6 24 17.4 Q16.6 17.6 15.4 28Z',
  },
  long: {
    back: 'M14.2 21 Q13.6 9.8 24 9.8 Q34.4 9.8 33.8 21 L36.4 46 L11.6 46Z',
    front: 'M15.4 30 Q14.6 13.2 24 14.6 Q33.4 13.2 32.6 30 Q31.4 17.6 24 17.4 Q16.6 17.6 15.4 30Z',
  },
  wavy: {
    back: 'M14 21 Q13.4 9.6 24 9.6 Q34.6 9.6 34 21 Q37.6 26 35 30 Q38.4 35 36 40 Q38 43 36.6 45 L11.4 45 Q10 43 12 40 Q9.6 35 13 30 Q10.4 26 14 21Z',
    front: 'M15.4 28 Q14.6 13.2 24 14.6 Q33.4 13.2 32.6 28 Q31.4 17.6 24 17.4 Q16.6 17.6 15.4 28Z',
  },
  curly: {
    back: 'M12 22 Q8.6 18 11.6 13.4 Q11.6 7.6 17.6 7.6 Q21 4.6 25.6 6.4 Q31.6 4.8 34.4 9.6 Q40 11 37.4 17 Q41 21.6 37.6 26 Q40.4 31 36.4 35 Q35 38.4 30.6 37 L17.4 37 Q13 38.4 11.6 35 Q7.6 31 10.4 26 Q7.4 23.6 12 22Z',
    front: 'M15.4 25 Q14.6 13.2 24 14.6 Q33.4 13.2 32.6 25 Q31.4 17.6 24 17.4 Q16.6 17.6 15.4 25Z',
  },
  ponytail: {
    back: 'M30.6 17 Q38.6 18 38.4 26 Q38.2 33 35.6 38 Q35.2 30.4 33.4 25Z',
    front: 'M15.2 21 Q14.4 10.6 24 10.6 Q33.6 10.6 32.8 21 Q31 15 24.4 15.2 Q18 14.8 15.2 21Z',
  },
  bun: {
    back: 'M24 2.6 A4.6 4.6 0 1 1 23.99 2.6Z',
    front: 'M15.2 21 Q14.4 10.6 24 10.6 Q33.6 10.6 32.8 21 Q31 15 24.4 15.2 Q18 14.8 15.2 21Z',
  },
}

/** Силуэт причёски: волосы цветом текста, голова и плечи — светлой заливкой с контуром. */
function HairIcon({ id }: { id: HairStyleId }) {
  const icon = ICONS[id]
  return (
    <svg viewBox="0 0 48 48" aria-hidden className="h-12 w-12">
      {icon.back && <path d={icon.back} fill="currentColor" />}
      <path
        d="M7 47 Q9 34 24 32.6 Q39 34 41 47Z"
        className="fill-mist stroke-current"
        strokeWidth="1.2"
        strokeOpacity="0.35"
      />
      <circle
        cx="24"
        cy="21"
        r="8.6"
        className="fill-mist stroke-current"
        strokeWidth="1.2"
        strokeOpacity="0.35"
      />
      {icon.front && <path d={icon.front} fill="currentColor" />}
    </svg>
  )
}

interface HairstylePickerProps {
  gender: BodyGender
  /** Выбранная причёска (уже приведённая к фигуре). */
  selected: HairStyleId
  onSelect: (id: HairStyleId) => void
  /** Цвет волос из анкеты цветотипа или null, если её ещё не заполняли. */
  hairColor: string | null
}

/** Карточки причёсок для фигуры и подсказка, откуда берётся цвет волос. */
export function HairstylePicker({ gender, selected, onSelect, hairColor }: HairstylePickerProps) {
  return (
    <div role="group" aria-labelledby="hairstyle-title" className="card space-y-5 p-6 sm:p-8">
      <div className="space-y-1">
        <p id="hairstyle-title" className="field-label">
          Причёска
        </p>
        <p className="text-sm text-stone">Появится на 3D-фигуре в примерочной.</p>
      </div>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {hairStylesFor(gender).map((style) => (
          <button
            key={style.id}
            type="button"
            aria-pressed={selected === style.id}
            onClick={() => onSelect(style.id)}
            className="chip flex flex-col items-center gap-1 px-1 pt-2 pb-2.5 text-xs font-medium"
          >
            <HairIcon id={style.id} />
            {style.label}
          </button>
        ))}
      </div>
      {hairColor ? (
        <p className="flex items-center gap-2 text-sm text-stone">
          <span
            aria-hidden
            className="h-4 w-4 rounded-full ring-1 ring-black/10"
            style={{ backgroundColor: hairColor }}
          />
          Цвет волос — из цветотипа.
        </p>
      ) : (
        <p className="text-sm text-stone">
          Цвет волос возьмём из{' '}
          <Link to="/color-type" className="link-underline">
            цветотипа
          </Link>
          , пока — по тону кожи.
        </p>
      )}
    </div>
  )
}
