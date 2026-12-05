// Переключатель локации поверх 3D-сцены (состояние — хук useFittingLocation). Загрузку и
// ошибку панорамы берёт из кэша запроса, который заполняет сама сцена.
import { skipToken, useQuery } from '@tanstack/react-query'
import { Aperture, Building2, Sofa, Trees, type LucideIcon } from 'lucide-react'
import {
  FITTING_LOCATION_ORDER,
  LOCATIONS,
  locationQueryKey,
  type FittingLocation,
} from './locations'

/** Значок каждой локации (Lucide, ISC). */
const LOCATION_ICONS: Record<FittingLocation, LucideIcon> = {
  studio: Aperture,
  street: Building2,
  loft: Sofa,
  park: Trees,
}

interface LocationSwitchProps {
  location: FittingLocation
  onChange: (location: FittingLocation) => void
}

/**
 * Кнопки-значки локаций в левом верхнем углу сцены. Под ними — строка состояния: пока
 * панорама грузится, и если она не загрузилась (тогда сцена остаётся в студии).
 */
export function LocationSwitch({ location, onChange }: LocationSwitchProps) {
  // Только чтение кэша: запрос запускает сцена, здесь skipToken ничего не грузит.
  const assets = useQuery({ queryKey: locationQueryKey(location), queryFn: skipToken })
  const hasPanorama = LOCATIONS[location].panorama !== null
  const loading = hasPanorama && !assets.data && !assets.error
  return (
    <div className="absolute top-3 left-3 space-y-1">
      <div
        role="group"
        aria-label="Локация"
        className="flex gap-1 rounded-full bg-white/80 px-1.5 py-1 shadow-sm"
      >
        {FITTING_LOCATION_ORDER.map((option) => {
          const Icon = LOCATION_ICONS[option]
          const selected = option === location
          return (
            <button
              key={option}
              type="button"
              title={LOCATIONS[option].label}
              aria-label={`Локация: ${LOCATIONS[option].label.toLowerCase()}`}
              aria-pressed={selected}
              onClick={() => onChange(option)}
              className={`rounded-full p-1.5 ${
                selected ? 'bg-brand text-white' : 'text-neutral-700 hover:bg-neutral-100'
              }`}
            >
              <Icon aria-hidden="true" className="h-4 w-4" />
            </button>
          )
        })}
      </div>
      {loading && (
        <p role="status" className="rounded-full bg-white/80 px-2 py-0.5 text-xs shadow-sm">
          Загружаем локацию…
        </p>
      )}
      {assets.error && (
        <p
          role="alert"
          className="rounded-md bg-white/90 px-2 py-0.5 text-xs text-red-700 shadow-sm"
        >
          {assets.error.message}
        </p>
      )}
    </div>
  )
}
