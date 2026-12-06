// Результат ИИ-стилиста: вещи капсулы, лучшие образы из них, смета и ссылки на магазины.
import { Link } from 'react-router-dom'
import { EmptyState, PageHeader } from '../components/PageHeader'
import { ItemCard } from '../features/capsule/ItemCard'
import { OutfitCard } from '../features/capsule/OutfitCard'
import { formatKzt } from '../features/capsule/labels'
import { bestOutfits, capsuleItems } from '../features/capsule/outfits'
import { usePreloadFittingRoom } from '../features/fitting/preload'
import { loadCapsule, loadColorType } from '../storage/localStore'
import type { Estimate } from '../types/analysis'

/** Пауза перед предзагрузкой примерки: сначала отрисовывается сама капсула. */
const CAPSULE_PRELOAD_DELAY_MS = 1500

/** Итог сметы: каждая вещь считается один раз. */
function EstimateCard({ estimate }: { estimate: Estimate }) {
  return (
    <aside className="grid gap-6 rounded-lg bg-ink p-8 text-white md:grid-cols-[1fr_auto] md:items-end md:p-12">
      <div className="space-y-3">
        <h2 className="text-[11px] tracking-[0.22em] text-white/50 uppercase">Смета</h2>
        <p className="text-lg leading-relaxed text-white/80">
          {estimate.items_count} вещей на {formatKzt(estimate.total_kzt)} из{' '}
          {formatKzt(estimate.budget_kzt)}.
          {estimate.within_budget
            ? ` Остаётся ${formatKzt(estimate.remaining_kzt)}.`
            : ' Бюджет превышен.'}
        </p>
      </div>
      <p className="text-4xl font-semibold tracking-[-0.04em] tabular-nums md:text-5xl">
        {formatKzt(estimate.total_kzt)}
      </p>
    </aside>
  )
}

/** Страница капсулы. Показывает последнюю собранную капсулу из браузера. */
export function CapsulePage() {
  const capsule = loadCapsule()
  // Пока человек смотрит образы, заранее качаем 3D-примерку: переход в неё будет быстрее.
  usePreloadFittingRoom(capsule !== null, CAPSULE_PRELOAD_DELAY_MS)
  if (!capsule) {
    return (
      <EmptyState>
        Капсулы пока нет.{' '}
        <Link to="/style" className="link-underline">
          Соберите её
        </Link>
        .
      </EmptyState>
    )
  }
  const items = capsuleItems(capsule)
  // Палитра цветотипа повышает оценку образов в «ваших» цветах; без неё оценка нейтральна.
  const outfits = bestOutfits(capsule, loadColorType()?.palette_hex ?? [])
  return (
    <section className="space-y-20">
      <PageHeader eyebrow="Шаг 04 · Капсула" title="Ваша капсула">
        <p className="text-ink">
          Тип фигуры: <strong>{capsule.body_type_title}</strong>. {capsule.summary}
        </p>
        <p className="text-sm">{capsule.fit_advice}</p>
      </PageHeader>
      <section className="space-y-8" aria-labelledby="capsule-items">
        <div className="flex items-end justify-between gap-4 border-b border-line pb-4">
          <h2 id="capsule-items" className="section-title">
            Вещи капсулы
          </h2>
          <span className="text-sm text-stone tabular-nums">{items.length}</span>
        </div>
        <ul className="grid grid-cols-2 gap-x-4 gap-y-10 md:gap-x-6 lg:grid-cols-3 xl:grid-cols-4">
          {items.map((item) => (
            <ItemCard key={item.product.id} item={item} />
          ))}
        </ul>
      </section>
      <section className="space-y-8" aria-labelledby="best-outfits">
        <div className="space-y-3 border-b border-line pb-4">
          <h2 id="best-outfits" className="section-title">
            Лучшие образы
          </h2>
          <p className="max-w-2xl text-sm text-stone">
            Сочетания из вещей капсулы: образы стилиста и подборки по размеру, цвету и стилю.
            Нажмите на образ, чтобы увидеть его целиком на 3D-фигуре.
          </p>
        </div>
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {outfits.map((outfit) => (
            <OutfitCard key={outfit.id} outfit={outfit} />
          ))}
        </ul>
      </section>
      <div className="space-y-4">
        <EstimateCard estimate={capsule.estimate} />
        <p className="text-xs text-stone">{capsule.disclaimer}</p>
      </div>
    </section>
  )
}
