// Подсказка «сервер просыпается»: вместо молчаливого ожидания человек видит, почему первый
// ответ идёт долго. Пропадает, как только сервер ответил.
import { Loader2 } from 'lucide-react'
import { isServerWaking, useElapsedMs, useServerWarmup } from './serverWake'

/** Строка с подсказкой; ничего не рисует, если сервер уже ответил или ответит вот-вот. */
export function ServerWakeNotice() {
  const health = useServerWarmup()
  const waitedMs = useElapsedMs(health.status === 'pending')
  if (!isServerWaking(health.status, waitedMs)) return null
  return (
    <p role="status" className="flex items-center gap-2 text-sm text-stone">
      <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden />
      Сервер просыпается после простоя, первый ответ может занять до минуты.
    </p>
  )
}
