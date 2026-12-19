// Страница образа: все вещи образа сразу на 3D-фигуре по меркам, размеры и сумма.
import { useQueries } from '@tanstack/react-query'
import { Suspense, lazy, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api/client'
import { EmptyState } from '../components/PageHeader'
import { ItemCard } from '../features/capsule/ItemCard'
import { formatKzt } from '../features/capsule/labels'
import { findOutfit, outfitId as outfitIdOf, type Outfit } from '../features/capsule/outfits'
import { ColorModeSwitch, SizeSwitcher, TightWarning } from '../features/fitting/FitPanel'
import type { ColorMode } from '../features/fitting/garment'
import { SkinToneSwitch } from '../features/fitting/SkinToneSwitch'
import { useHairLook } from '../features/fitting/useHairLook'
import { useSkinTone } from '../features/fitting/useSkinTone'
import { LocationSwitch } from '../features/fitting/LocationSwitch'
import { useFittingLocation } from '../features/fitting/useFittingLocation'
import { splitLookPieces, type LookPiece } from '../features/fitting/accessories/lookPieces'
import { loadFittingScene, usePreloadFittingRoom } from '../features/fitting/preload'
import type { LookAiInput } from '../features/look-ai/context'
import { LookReviewPanel } from '../features/look-ai/LookReviewPanel'
import { ReplaceItemPanel } from '../features/look-ai/ReplaceItemPanel'
import { applyReplacement, itemsAfterReplacement } from '../features/look-ai/swap'
import {
  loadCapsule,
  loadCapsuleParams,
  loadColorType,
  loadMeasurements,
  saveCapsule,
} from '../storage/localStore'
import type { SizeOption, SizeRecommendation } from '../types/analysis'
import type { Measurements } from '../types/body'
import type { ReplaceScope, ReplacementOption } from '../types/lookAi'

const FittingScene = lazy(loadFittingScene)

/** Ищет образ из адреса среди сочетаний сохранённой капсулы. */
function loadOutfit(id: string): Outfit | undefined {
  const capsule = loadCapsule()
  if (!capsule) return undefined
  return findOutfit(capsule, loadColorType()?.palette_hex ?? [], id)
}

/** Короткое сообщение со ссылкой, когда показать нечего. */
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

/** Рекомендации размера для каждой вещи образа; ошибка любой — ошибка страницы. */
function useOutfitSizes(outfit: Outfit | undefined, measurements: Measurements | null) {
  return useQueries({
    queries: (outfit?.items ?? []).map((item) => ({
      queryKey: ['size', item.product.id, measurements],
      queryFn: () => api.recommendSize(item.product.id, measurements as Measurements),
      enabled: Boolean(measurements),
    })),
    combine: (results) => ({
      data: results.every((result) => result.data)
        ? results.map((result) => result.data as SizeRecommendation)
        : null,
      error: results.find((result) => result.error)?.error ?? null,
    }),
  })
}

/**
 * Данные для ИИ-замены и разбора: капсула, её стиль и повод, цветотип и выбранные размеры.
 * Пока размеры не посчитаны, ИИ-функции не показываются.
 */
function useLookAiInput(
  measurements: Measurements | null,
  outfit: Outfit | undefined,
  pieces: LookPiece[],
): LookAiInput | null {
  const [saved] = useState(() => ({
    capsule: loadCapsule(),
    params: loadCapsuleParams(),
    colorType: loadColorType(),
  }))
  return useMemo(() => {
    if (!measurements || !outfit || !saved.capsule || pieces.length === 0) return null
    const sizes = pieces.map((piece) => piece.option)
    return { ...saved, capsule: saved.capsule, measurements, outfit, sizes }
  }, [measurements, outfit, saved, pieces])
}

/**
 * Страница образа /looks/:outfitId. Ключ по адресу пересоздаёт страницу после замены вещи:
 * образ, размеры и 3D-фигура читаются заново для нового набора вещей.
 */
export function LookPage() {
  const outfitId = useParams().outfitId ?? ''
  return <LookView key={outfitId} outfitId={outfitId} />
}

/** Содержимое страницы образа. */
function LookView({ outfitId }: { outfitId: string }) {
  const navigate = useNavigate()
  // Данные читаются один раз: иначе 3D-сетка пересчитывалась бы при каждом рендере.
  const [measurements] = useState(loadMeasurements)
  const [outfit] = useState(() => loadOutfit(outfitId))
  const [picked, setPicked] = useState<Record<number, SizeOption>>({})
  const [colorMode, setColorMode] = useState<ColorMode>('product')
  const [skinTone, setSkinTone] = useSkinTone()
  // Хук до ранних выходов: без мерок фигура по умолчанию женская, причёска потом не видна.
  const hair = useHairLook(measurements?.gender ?? 'female')
  const [location, setLocation] = useFittingLocation()
  // Код сцены и модель тела качаются параллельно, не дожидаясь друг друга.
  usePreloadFittingRoom()
  const sizes = useOutfitSizes(outfit, measurements)
  // Переход с карточки внизу капсулы: открываем образ сверху, с 3D-фигуры.
  // Фигурные скобки обязательны: в новых браузерах scrollTo возвращает Promise, а React
  // принял бы его за функцию очистки эффекта и упал бы при уходе со страницы.
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [outfitId])

  // Вещи уже отсортированы по слоям: низ или платье, верх, верхняя одежда, затем обувь
  // и аксессуары. Сцене одежда и аксессуары отдаются отдельно.
  const pieces = useMemo<LookPiece[]>(() => {
    if (!outfit || !sizes.data) return []
    const recommendations = sizes.data
    return outfit.items.map((item, index) => ({
      category: item.product.category,
      colorHex: item.product.color_hex,
      colorName: item.product.color_name,
      title: item.product.title,
      option: picked[item.product.id] ?? (recommendations[index] as SizeRecommendation).recommended,
    }))
  }, [outfit, sizes.data, picked])
  const scene = useMemo(() => splitLookPieces(pieces), [pieces])
  const aiInput = useLookAiInput(measurements, outfit, pieces)

  /** Сохраняет замену в капсуле и открывает страницу образа с новой вещью. */
  function applyChoice(oldId: number, option: ReplacementOption, scope: ReplaceScope) {
    if (!aiInput) return
    saveCapsule(applyReplacement(aiInput.capsule, aiInput.outfit, oldId, option.item, scope))
    navigate(`/looks/${outfitIdOf(itemsAfterReplacement(aiInput.outfit, oldId, option.item))}`)
  }

  if (!measurements) return <Notice text="Сначала" to="/measurements" link="введите мерки" />
  if (!outfit) {
    return (
      <Notice text="Такого образа нет в вашей капсуле." to="/capsule" link="Вернуться к капсуле" />
    )
  }
  if (sizes.error) {
    return (
      <p role="alert" className="alert-error">
        Не удалось подобрать размеры: {sizes.error.message}
      </p>
    )
  }
  return (
    <section className="space-y-12">
      <header className="animate-rise space-y-5">
        <Link
          to="/capsule"
          className="inline-flex items-center gap-2 text-[11px] font-medium tracking-[0.22em] text-stone uppercase transition-colors hover:text-ink"
        >
          ← К капсуле
        </Link>
        <h1 className="page-title max-w-4xl">{outfit.title}</h1>
        <p className="max-w-2xl leading-relaxed text-stone">{outfit.explanation}</p>
        <p className="text-sm">
          Весь образ:{' '}
          <strong className="text-xl tracking-[-0.02em] tabular-nums">
            {formatKzt(outfit.totalKzt)}
          </strong>
        </p>
      </header>
      <div className="grid items-start gap-8 md:grid-cols-[3fr_2fr] lg:gap-12">
        <div className="relative h-[460px] overflow-hidden rounded-lg bg-mist md:sticky md:top-24 md:h-[640px]">
          {sizes.data ? (
            <Suspense fallback={<p className="p-6 text-sm text-stone">Загружаем 3D…</p>}>
              <FittingScene
                measurements={measurements}
                garments={scene.garments}
                accessories={scene.accessories}
                colorMode={colorMode}
                skinTone={skinTone}
                hair={hair}
                location={location}
              />
            </Suspense>
          ) : (
            <p className="p-6 text-sm text-stone">Считаем посадку…</p>
          )}
          <LocationSwitch location={location} onChange={setLocation} />
          <SkinToneSwitch tone={skinTone} onChange={setSkinTone} />
        </div>
        <div className="space-y-6">
          <ColorModeSwitch colorMode={colorMode} onColorModeChange={setColorMode} />
          {sizes.data &&
            outfit.items.map((item, index) => {
              const recommendation = sizes.data?.[index] as SizeRecommendation
              return (
                <div key={item.product.id} className="space-y-3 border-t border-line pt-5">
                  <p className="field-label">{item.product.title}</p>
                  <SizeSwitcher
                    label={`Размер: ${item.product.title}`}
                    options={recommendation.options}
                    recommendedLabel={recommendation.recommended.size_label}
                    selected={pieces[index]?.option ?? recommendation.recommended}
                    onSelect={(option) =>
                      setPicked((current) => ({ ...current, [item.product.id]: option }))
                    }
                  />
                  <TightWarning
                    selected={pieces[index]?.option ?? recommendation.recommended}
                    options={recommendation.options}
                  />
                  {aiInput && (
                    <ReplaceItemPanel
                      input={aiInput}
                      item={item}
                      onApply={(option, scope) => applyChoice(item.product.id, option, scope)}
                    />
                  )}
                </div>
              )
            })}
          {aiInput && (
            <div className="border-t border-line pt-5">
              <LookReviewPanel input={aiInput} />
            </div>
          )}
        </div>
      </div>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-10 md:gap-x-6 lg:grid-cols-4">
        {outfit.items.map((item) => (
          <ItemCard key={item.product.id} item={item} />
        ))}
      </ul>
      <p className="text-xs text-stone">
        3D-фигура построена только из ваших мерок прямо в браузере. Вещи надеты слоями: низ, верх,
        верхняя одежда, затем обувь и аксессуары. Каблук на манекене не показан: поза фигуры одна
        для всей обуви. Вращайте фигуру пальцем или мышью.
      </p>
    </section>
  )
}
