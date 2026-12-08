// Корневой компонент: маршруты приложения. Главная входит в основной файл сайта, остальные
// страницы грузятся отдельными файлами при первом переходе на них: так первая загрузка
// легче, а страницы, которые человек не открыл, не качаются вовсе.
import { Suspense, lazy, type ComponentType } from 'react'
import { Link, Route, Routes } from 'react-router-dom'
import { Layout } from './components/Layout'
import { EmptyState } from './components/PageHeader'
import { ThumbnailHost } from './features/capsule/ThumbnailHost'
import { HomePage } from './pages/HomePage'

/**
 * Ленивая страница из модуля с именованным экспортом: React.lazy ждёт экспорт по умолчанию,
 * поэтому нужный компонент переупаковывается в него.
 */
function lazyPage<Name extends string>(
  load: () => Promise<Record<Name, ComponentType>>,
  name: Name,
) {
  return lazy(async () => ({ default: (await load())[name] }))
}

const MeasurementsPage = lazyPage(() => import('./pages/MeasurementsPage'), 'MeasurementsPage')
const ColorTypePage = lazyPage(() => import('./pages/ColorTypePage'), 'ColorTypePage')
const StylePage = lazyPage(() => import('./pages/StylePage'), 'StylePage')
const CapsulePage = lazyPage(() => import('./pages/CapsulePage'), 'CapsulePage')
const FittingRoomPage = lazyPage(() => import('./pages/FittingRoomPage'), 'FittingRoomPage')
const LookPage = lazyPage(() => import('./pages/LookPage'), 'LookPage')
const PrivacyPage = lazyPage(() => import('./pages/PrivacyPage'), 'PrivacyPage')
const SupportPage = lazyPage(() => import('./pages/SupportPage'), 'SupportPage')

/** Пока файл страницы грузится (доли секунды), показываем спокойную строку. */
function PageLoading() {
  return <p className="py-20 text-center text-stone">Загрузка…</p>
}

/** Таблица маршрутов. Новые экраны добавляются сюда. */
export default function App() {
  return (
    <Layout>
      <Suspense fallback={<PageLoading />}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/measurements" element={<MeasurementsPage />} />
          <Route path="/color-type" element={<ColorTypePage />} />
          <Route path="/style" element={<StylePage />} />
          <Route path="/capsule" element={<CapsulePage />} />
          <Route path="/fitting/:productId" element={<FittingRoomPage />} />
          <Route path="/looks/:outfitId" element={<LookPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/support" element={<SupportPage />} />
          <Route
            path="*"
            element={
              <EmptyState>
                Страница не найдена.{' '}
                <Link to="/" className="link-underline">
                  На главную
                </Link>
              </EmptyState>
            }
          />
        </Routes>
      </Suspense>
      {/* Скрытая 3D-сцена миниатюр вещей: одна на всё приложение, работает по запросу карточек. */}
      <ThumbnailHost />
    </Layout>
  )
}
