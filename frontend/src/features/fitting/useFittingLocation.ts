// Хук локации примерки: выбор сохраняется только в браузере (storage/localStore.ts).
import { useCallback, useState } from 'react'
import { loadFittingLocation, saveFittingLocation } from '../../storage/localStore'
import type { FittingLocation } from './locations'

/**
 * Локация примерки: читается из localStorage один раз и сохраняется при смене.
 * Если браузер запретил запись, выбор просто живёт до ухода со страницы.
 */
export function useFittingLocation(): [FittingLocation, (location: FittingLocation) => void] {
  const [location, setLocation] = useState(loadFittingLocation)
  const change = useCallback((next: FittingLocation) => {
    setLocation(next)
    saveFittingLocation(next)
  }, [])
  return [location, change]
}
