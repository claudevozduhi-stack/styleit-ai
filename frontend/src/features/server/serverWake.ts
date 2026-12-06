// «Будильник» бэкенда. Бесплатный хостинг (Render) усыпляет сервер после 15 минут простоя, и
// первый запрос ждёт его пробуждения до минуты. Поэтому сайт сразу при открытии шлёт лёгкий
// запрос /health: сервер просыпается, пока человек вводит мерки, а не когда он нажал
// «Собрать капсулу». Пока вкладка открыта, запрос повторяется, и сервер не засыпает.
// В запросе нет никаких данных о человеке: только GET /health без тела и заголовков клиента.
import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { api } from '../../api/client'

/** Ключ запроса проверки сервера: общий для «будильника» и подсказки о пробуждении. */
export const SERVER_HEALTH_QUERY_KEY = ['server-health'] as const

/** Как часто повторять проверку, пока вкладка открыта: меньше 15 минут сна Render. */
export const KEEP_AWAKE_INTERVAL_MS = 10 * 60 * 1000

/** Через сколько миллисекунд ожидания показывать подсказку «сервер просыпается». */
export const WAKE_NOTICE_DELAY_MS = 3000

/** Пауза между повторами, пока сервер просыпается (он отвечает ошибкой шлюза). */
const WAKE_RETRY_DELAY_MS = 5000

/** Повторов хватает примерно на минуту пробуждения. */
const WAKE_RETRIES = 12

/**
 * Хук «будильника»: запрос /health с повтором, пока сервер не проснётся, и затем раз в
 * десять минут, пока вкладка активна (в фоне TanStack Query интервал не крутит).
 */
export function useServerWarmup() {
  return useQuery({
    queryKey: SERVER_HEALTH_QUERY_KEY,
    queryFn: api.health,
    staleTime: KEEP_AWAKE_INTERVAL_MS,
    refetchInterval: KEEP_AWAKE_INTERVAL_MS,
    retry: WAKE_RETRIES,
    retryDelay: WAKE_RETRY_DELAY_MS,
  })
}

/**
 * Показывать ли подсказку о пробуждении: сервер ещё не ответил ни разу и ждём уже дольше
 * WAKE_NOTICE_DELAY_MS. Быстрый ответ подсказку не показывает, чтобы она не мигала.
 */
export function isServerWaking(status: 'pending' | 'success' | 'error', waitedMs: number): boolean {
  return status === 'pending' && waitedMs >= WAKE_NOTICE_DELAY_MS
}

/** Сколько миллисекунд прошло с монтирования компонента; обновляется раз в секунду. */
export function useElapsedMs(active: boolean): number {
  const [startedAt] = useState(() => Date.now())
  const [now, setNow] = useState(startedAt)
  useEffect(() => {
    if (!active) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [active])
  return now - startedAt
}
