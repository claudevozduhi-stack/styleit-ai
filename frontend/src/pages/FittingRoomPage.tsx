// 3D-примерочная: 3D-фигура по меркам и вещь из капсулы в любом размере сетки.
import { useQuery } from '@tanstack/react-query'
import { Suspense, lazy, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../api/client'
import { EmptyState, PageHeader } from '../components/PageHeader'
import { FitPanel } from '../features/fitting/FitPanel'
import { SkinToneSwitch } from '../features/fitting/SkinToneSwitch'
import { useHairLook } from '../features/fitting/useHairLook'
import { useSkinTone } from '../features/fitting/useSkinTone'
import { LocationSwitch } from '../features/fitting/LocationSwitch'
import { useFittingLocation } from '../features/fitting/useFittingLocation'
import { ServerWakeNotice } from '../features/server/ServerWakeNotice'
import type { ColorMode } from '../features/fitting/garment'
import { splitOutfit, type SceneOutfit } from '../features/fitting/accessories/outfitParts'
import { loadFittingScene, usePreloadFittingRoom } from '../features/fitting/preload'
import { loadCapsule, loadMeasurements } from '../storage/localStore'
import type { SizeOption } from '../types/analysis'
import { isAccessory, type Product } from '../types/catalog'

const FittingScene = lazy(loadFittingScene)

/** Ищет товар среди вещей сохранённой капсулы. */
function findCapsuleProduct(productId: number): Product | undefined {
  return loadCapsule()
    ?.looks.flatMap((look) => look.items)
    .find((item) => item.product.id === productId)?.product
}

/** Короткое сообщение со ссылкой, когда примерить нечего. */
function Notice({ text, to, link }: { text: string; to: string; link: string }) {
  return (
    <EmptyState>
      {text}{' '}
      <Link to={to} className="link-underline">
        {link}
      </Link>
      .
    </EmptyState>
  )
}

/** Страница примерочной для товара из адреса /fitting/:productId. */
export function FittingRoomPage() {
  const productId = Number(useParams().productId)
  // Мерки и товар читаются один раз: иначе 3D-сетка пересчитывалась бы при каждом рендере.
  const [measurements] = useState(loadMeasurements)
  const [product] = useState(() => findCapsuleProduct(productId))
  const [picked, setPicked] = useState<SizeOption | null>(null)
  const [colorMode, setColorMode] = useState<ColorMode>('fit')
  const [skinTone, setSkinTone] = useSkinTone()
  // Хук до ранних выходов: без мерок фигура по умолчанию женская, причёска потом не видна.
  const hair = useHairLook(measurements?.gender ?? 'female')
  const [location, setLocation] = useFittingLocation()
  // Код сцены и модель тела качаются параллельно, не дожидаясь друг друга.
  usePreloadFittingRoom()

  const query = useQuery({
    queryKey: ['size', productId, measurements],
    queryFn: () => api.recommendSize(productId, measurements!),
    enabled: Boolean(measurements && product),
  })
  const selected = picked ?? query.data?.recommended
  // Один образ на выбранный размер, чтобы 3D-сетка не пересчитывалась при каждом рендере.
  // Одежда надевается на манекен, обувь заменяет нейтральную пару, аксессуар — поверх белья.
  const scene = useMemo<SceneOutfit>(
    () =>
      splitOutfit(
        product && selected
          ? [
              {
                category: product.category,
                colorHex: product.color_hex,
                option: selected,
                title: product.title,
              },
            ]
          : [],
      ),
    [product, selected],
  )

  if (!measurements) return <Notice text="Сначала" to="/measurements" link="введите мерки" />
  if (!product) {
    return <Notice text="Этой вещи нет в вашей капсуле." to="/capsule" link="Вернуться к капсуле" />
  }
  if (query.isPending) {
    return (
      <div className="flex flex-col items-center gap-4 py-20">
        <p className="text-stone">Считаем посадку…</p>
        <ServerWakeNotice />
      </div>
    )
  }
  if (query.isError) {
    return (
      <p role="alert" className="alert-error">
        Не удалось подобрать размер: {query.error.message}
      </p>
    )
  }

  const recommendation = query.data
  const chosen = selected ?? recommendation.recommended
  const accessory = isAccessory(product.category)
  return (
    <section className="space-y-12">
      <PageHeader eyebrow={`3D-примерка · ${product.brand}`} title={`Примерка: ${product.title}`}>
        <p>
          {accessory ? 'Размер: ' : 'Рекомендуем '}
          <strong className="text-ink">{recommendation.recommended.size_label}</strong>.{' '}
          {recommendation.note}
        </p>
      </PageHeader>
      <div className="grid items-start gap-8 md:grid-cols-[3fr_2fr] lg:gap-12">
        <div className="relative h-[460px] overflow-hidden rounded-lg bg-mist md:sticky md:top-24 md:h-[640px]">
          <Suspense fallback={<p className="p-6 text-sm text-stone">Загружаем 3D…</p>}>
            <FittingScene
              measurements={measurements}
              garments={scene.garments}
              shoe={scene.shoe}
              accessories={scene.accessories}
              colorMode={colorMode}
              skinTone={skinTone}
              hair={hair}
              location={location}
            />
          </Suspense>
          <LocationSwitch location={location} onChange={setLocation} />
          <SkinToneSwitch tone={skinTone} onChange={setSkinTone} />
        </div>
        {accessory ? (
          // У обуви и аксессуаров нет посадки по размерной сетке: переключать нечего.
          <p className="text-sm leading-relaxed text-stone">
            Обувь и аксессуары показаны на фигуре в цвете товара. Посадку по зонам считаем только
            для одежды.
          </p>
        ) : (
          <FitPanel
            options={recommendation.options}
            recommendedLabel={recommendation.recommended.size_label}
            selected={chosen}
            onSelect={setPicked}
            colorMode={colorMode}
            onColorModeChange={setColorMode}
          />
        )}
      </div>
      <p className="text-xs text-stone">
        3D-фигура построена только из ваших мерок прямо в браузере. Вращайте её пальцем или мышью.
      </p>
    </section>
  )
}
