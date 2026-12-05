// Корневой компонент: маршруты приложения.
import { Link, Route, Routes } from 'react-router-dom'
import { Layout } from './components/Layout'
import { EmptyState } from './components/PageHeader'
import { CapsulePage } from './pages/CapsulePage'
import { ColorTypePage } from './pages/ColorTypePage'
import { FittingRoomPage } from './pages/FittingRoomPage'
import { HomePage } from './pages/HomePage'
import { LookPage } from './pages/LookPage'
import { MeasurementsPage } from './pages/MeasurementsPage'
import { PrivacyPage } from './pages/PrivacyPage'
import { StylePage } from './pages/StylePage'
import { SupportPage } from './pages/SupportPage'

/** Таблица маршрутов. Новые экраны добавляются сюда. */
export default function App() {
  return (
    <Layout>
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
    </Layout>
  )
}
