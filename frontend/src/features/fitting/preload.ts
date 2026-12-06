// Ранняя загрузка 3D-примерки: код сцены (three.js) и модель тела MakeHuman начинают качаться
// параллельно и заранее — на странице капсулы, пока человек смотрит образы, и сразу при входе
// в примерочную, не дожидаясь, пока код сцены загрузится и сам запросит модель.
// Оба модуля подключаются динамически, поэтому основной файл сайта от этого не растёт.
import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import type { HumanModel } from '../avatar/humanModel'

/** Ключ запроса модели тела: один и тот же у предзагрузки и у сцены. */
export const HUMAN_MODEL_QUERY_KEY = ['human-model'] as const

/** Параметры запроса модели тела для TanStack Query (общие для сцены и предзагрузки). */
export function humanModelQuery() {
  return {
    queryKey: HUMAN_MODEL_QUERY_KEY,
    queryFn: async (): Promise<HumanModel> => {
      const { loadHumanModel } = await import('../avatar/humanLoader')
      return loadHumanModel()
    },
    // Модель не меняется, пока открыта страница: качаем её один раз.
    staleTime: Infinity,
  }
}

/** Загружает модуль 3D-сцены. Повторный вызов отдаёт тот же модуль из кэша браузера. */
export function loadFittingScene() {
  return import('./FittingScene')
}

/**
 * Запускает загрузку кода сцены и модели тела, не дожидаясь результата. Ошибку сети здесь
 * только записываем в консоль: страница примерки сама повторит загрузку и покажет сообщение.
 */
export function preloadFittingRoom(queryClient: QueryClient): void {
  loadFittingScene().catch((error: unknown) => {
    console.warn('Предзагрузка 3D-сцены не удалась, повторим при открытии примерки', error)
  })
  void queryClient.prefetchQuery(humanModelQuery())
}

/**
 * Хук: предзагрузка примерки после монтирования страницы через delayMs, если enabled.
 * Задержка нужна на странице капсулы, чтобы сначала отрисовалась сама страница, а потом
 * пошли тяжёлые файлы; без капсулы примерять нечего, и предзагрузка выключается.
 */
export function usePreloadFittingRoom(enabled = true, delayMs = 0): void {
  const queryClient = useQueryClient()
  useEffect(() => {
    if (!enabled) return
    const timer = window.setTimeout(() => preloadFittingRoom(queryClient), delayMs)
    return () => window.clearTimeout(timer)
  }, [queryClient, enabled, delayMs])
}
