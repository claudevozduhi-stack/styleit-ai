// Хук тона кожи: выбор сохраняется только в браузере (storage/localStore.ts).
import { useCallback, useState } from 'react'
import { loadSkinTone, saveSkinTone } from '../../storage/localStore'
import type { SkinTone } from './skinTone'

/**
 * Тон кожи: читается из localStorage один раз и сохраняется при смене.
 * Если браузер запретил запись, выбор просто живёт до ухода со страницы.
 */
export function useSkinTone(): [SkinTone, (tone: SkinTone) => void] {
  const [tone, setTone] = useState(loadSkinTone)
  const change = useCallback((next: SkinTone) => {
    setTone(next)
    saveSkinTone(next)
  }, [])
  return [tone, change]
}
