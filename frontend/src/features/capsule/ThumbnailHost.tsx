// Подключает скрытую сцену миниатюр (ThumbnailStudio) только когда карточкам нужны картинки
// и браузер умеет WebGL. Без WebGL или при ошибке сцены карточки остаются с цветом вещи.
import { Component, Suspense, lazy, useEffect, useSyncExternalStore, type ReactNode } from 'react'
import { disableThumbnails, hasThumbnailWork, subscribeThumbnails } from './thumbnailStore'

const ThumbnailStudio = lazy(() => import('./ThumbnailStudio'))

/** Результат проверки WebGL: считается один раз за сеанс, при первой нужде. */
let webGlSupport: boolean | null = null

/** Умеет ли браузер WebGL (без него three.js не нарисует ни одной вещи). */
function webGlAvailable(): boolean {
  if (webGlSupport === null) {
    try {
      const canvas = document.createElement('canvas')
      webGlSupport = Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'))
    } catch (error) {
      console.warn('Проверка WebGL не удалась, миниатюры вещей выключены', error)
      webGlSupport = false
    }
  }
  return webGlSupport
}

/** Ловит ошибку загрузки или работы сцены и выключает миниатюры до перезагрузки страницы. */
class StudioBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true }
  }

  componentDidCatch(error: unknown): void {
    console.error('Сцена миниатюр вещей не работает, карточки остаются с цветом', error)
    disableThumbnails()
  }

  render(): ReactNode {
    return this.state.failed ? null : this.props.children
  }
}

/** Точка подключения сцены миниатюр: один раз на всё приложение. */
export function ThumbnailHost() {
  const work = useSyncExternalStore(subscribeThumbnails, hasThumbnailWork)
  const supported = work && webGlAvailable()
  useEffect(() => {
    if (work && !supported) disableThumbnails()
  }, [work, supported])
  if (!supported) return null
  return (
    <StudioBoundary>
      <Suspense fallback={null}>
        <ThumbnailStudio />
      </Suspense>
    </StudioBoundary>
  )
}
