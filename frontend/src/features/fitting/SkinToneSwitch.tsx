// Переключатель тона кожи поверх 3D-сцены (состояние — хук useSkinTone).
import { Swatch } from '../../components/Swatch'
import { SKIN_TONES, SKIN_TONE_ORDER, type SkinTone } from './skinTone'

interface SkinToneSwitchProps {
  tone: SkinTone
  onChange: (tone: SkinTone) => void
}

/**
 * Кружки тона кожи в углу сцены, от светлого к тёмному. На телефоне — столбиком у правого
 * края: в строку пять кружков закрывали бы лицо фигуры.
 */
export function SkinToneSwitch({ tone, onChange }: SkinToneSwitchProps) {
  return (
    <div
      role="group"
      aria-label="Тон кожи"
      className="absolute top-4 right-4 flex flex-col gap-2.5 rounded-full border border-line bg-white/90 px-2 py-3 backdrop-blur sm:flex-row sm:px-3 sm:py-2"
    >
      {SKIN_TONE_ORDER.map((option) => (
        <Swatch
          key={option}
          size="sm"
          color={SKIN_TONES[option].skin}
          label={`Кожа: ${SKIN_TONES[option].label.toLowerCase()}`}
          selected={option === tone}
          onClick={() => onChange(option)}
        />
      ))}
    </div>
  )
}
