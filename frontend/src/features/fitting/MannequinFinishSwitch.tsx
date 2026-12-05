// Переключатель отделки манекена поверх 3D-сцены (состояние — хук useMannequinFinish).
import { Swatch } from '../../components/Swatch'
import { MANNEQUIN_FINISHES, MANNEQUIN_FINISH_ORDER, type MannequinFinish } from './mannequinFinish'

interface MannequinFinishSwitchProps {
  finish: MannequinFinish
  onChange: (finish: MannequinFinish) => void
}

/** Кружки цвета манекена в углу сцены: белый, телесный, графит. */
export function MannequinFinishSwitch({ finish, onChange }: MannequinFinishSwitchProps) {
  return (
    <div
      role="group"
      aria-label="Цвет манекена"
      className="absolute top-4 right-4 flex gap-2.5 rounded-full border border-line bg-white/90 px-3 py-2 backdrop-blur"
    >
      {MANNEQUIN_FINISH_ORDER.map((option) => (
        <Swatch
          key={option}
          size="sm"
          color={MANNEQUIN_FINISHES[option].hex}
          label={`Манекен: ${MANNEQUIN_FINISHES[option].label.toLowerCase()}`}
          selected={option === finish}
          onClick={() => onChange(option)}
        />
      ))}
    </div>
  )
}
