// Хук отделки манекена: выбор сохраняется только в браузере (storage/localStore.ts).
import { useCallback, useState } from 'react'
import { loadMannequinFinish, saveMannequinFinish } from '../../storage/localStore'
import type { MannequinFinish } from './mannequinFinish'

/**
 * Отделка манекена: читается из localStorage один раз и сохраняется при смене.
 * Если браузер запретил запись, выбор просто живёт до ухода со страницы.
 */
export function useMannequinFinish(): [MannequinFinish, (finish: MannequinFinish) => void] {
  const [finish, setFinish] = useState(loadMannequinFinish)
  const change = useCallback((next: MannequinFinish) => {
    setFinish(next)
    saveMannequinFinish(next)
  }, [])
  return [finish, change]
}
