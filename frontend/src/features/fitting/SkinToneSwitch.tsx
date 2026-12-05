// Переключатель тона кожи поверх 3D-сцены (состояние — хук useSkinTone).
import { Swatch } from '../../components/Swatch'
import { SKIN_TONES, SKIN_TONE_ORDER, type SkinTone } from './skinTone'

interface SkinToneSwitchProps {
  tone: SkinTone
  onChange: (tone: SkinTone) => void
}

/** Кружки тона кожи в углу сцены, от светлого к тёмному. */
export function SkinToneSwitch({ tone, onChange }: SkinToneSwitchProps) {
  return (
    <div
      role="group"
      aria-label="Тон кожи"
      className="absolute top-4 right-4 flex gap-2.5 rounded-full border border-line bg-white/90 px-3 py-2 backdrop-blur"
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
