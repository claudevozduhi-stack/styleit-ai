// Очередь и кэш миниатюр вещей. Карточки просят миниатюру, единственная скрытая 3D-сцена
// (ThumbnailStudio) рисует их по одной и кладёт сюда картинку. Кэш живёт в памяти, пока
// открыта вкладка: ничего не сохраняется и никуда не отправляется.
import { useEffect, useState, useSyncExternalStore } from 'react'
import { loadMeasurements } from '../../storage/localStore'
import type { Measurements } from '../../types/body'
import type { Product } from '../../types/catalog'
import type { SceneGarment } from '../fitting/layers'
import { thumbnailGarment, thumbnailKey, thumbnailMeasurements } from './thumbnailGarment'

/** Что нарисовать: вещь, фигура и ключ кэша. */
export interface ThumbnailJob {
  key: string
  garment: SceneGarment
  measurements: Measurements
}

/** Состояние миниатюры: в очереди, рисуется, готова (адрес картинки) или не удалась. */
type ThumbnailState =
  | { status: 'queued'; job: ThumbnailJob }
  | { status: 'rendering' }
  | { status: 'ready'; url: string }
  | { status: 'failed' }

const states = new Map<string, ThumbnailState>()
const listeners = new Set<() => void>()
/** Миниатюры больше не рисуются: нет WebGL или 3D-сцена упала. */
let disabled = false

function notify(): void {
  listeners.forEach((listener) => listener())
}

/** Подписка на любые изменения очереди и кэша (для useSyncExternalStore). */
export function subscribeThumbnails(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Ставит вещь в очередь, если её миниатюры ещё нет и она не рисуется. */
export function requestThumbnail(job: ThumbnailJob): void {
  if (states.has(job.key)) return
  states.set(job.key, disabled ? { status: 'failed' } : { status: 'queued', job })
  notify()
}

/** Готовая картинка по ключу или null, пока её нет. */
export function thumbnailUrl(key: string): string | null {
  const state = states.get(key)
  return state?.status === 'ready' ? state.url : null
}

/** Есть ли работа для 3D-сцены: вещи в очереди или вещь, которая рисуется сейчас. */
export function hasThumbnailWork(): boolean {
  for (const state of states.values()) {
    if (state.status === 'queued' || state.status === 'rendering') return true
  }
  return false
}

/** Есть ли вещи, которые ждут в очереди (без той, что рисуется сейчас). */
export function hasQueuedThumbnail(): boolean {
  for (const state of states.values()) {
    if (state.status === 'queued') return true
  }
  return false
}

/** Берёт первую вещь из очереди и отмечает, что она рисуется; null — очередь пуста. */
export function takeThumbnailJob(): ThumbnailJob | null {
  for (const [key, state] of states) {
    if (state.status !== 'queued') continue
    states.set(key, { status: 'rendering' })
    return state.job
  }
  return null
}

/** Возвращает вещь в очередь, если сцену закрыли раньше, чем она её нарисовала. */
export function requeueThumbnail(job: ThumbnailJob): void {
  if (states.get(job.key)?.status !== 'rendering') return
  states.set(job.key, disabled ? { status: 'failed' } : { status: 'queued', job })
  notify()
}

/** Сохраняет готовую картинку. */
export function resolveThumbnail(key: string, url: string): void {
  states.set(key, { status: 'ready', url })
  notify()
}

/** Отмечает, что вещь нарисовать не удалось: карточка останется с цветом вещи. */
export function failThumbnail(key: string): void {
  states.set(key, { status: 'failed' })
  notify()
}

/**
 * Выключает миниатюры до перезагрузки страницы (нет WebGL или ошибка сцены): все вещи
 * в очереди и в работе отмечаются неудачными, новые сразу получают тот же статус.
 */
export function disableThumbnails(): void {
  disabled = true
  for (const [key, state] of states) {
    if (state.status === 'queued' || state.status === 'rendering') {
      states.set(key, { status: 'failed' })
    }
  }
  notify()
}

/** Очищает очередь и кэш. Только для тестов: в приложении кэш живёт до закрытия вкладки. */
export function resetThumbnails(): void {
  states.clear()
  disabled = false
  notify()
}

/**
 * Хук карточки: просит миниатюру вещи на фигуре человека и возвращает адрес картинки,
 * когда она готова (до этого — null, карточка показывает цвет вещи).
 */
export function useGarmentThumbnail(product: Product): string | null {
  // Мерки читаются один раз: иначе ключ кэша пересчитывался бы при каждом рендере.
  const [saved] = useState(loadMeasurements)
  const { id, gender, category, color_hex: colorHex, title } = product
  const key = thumbnailKey(id, thumbnailMeasurements({ gender }, saved))
  useEffect(() => {
    requestThumbnail({
      key,
      measurements: thumbnailMeasurements({ gender }, saved),
      garment: thumbnailGarment({ category, color_hex: colorHex, title }),
    })
  }, [key, gender, saved, category, colorHex, title])
  return useSyncExternalStore(subscribeThumbnails, () => thumbnailUrl(key))
}
