// Карточка вещи капсулы: 3D-миниатюра вместо фото, размер, цена и ссылки на примерку и магазин.
import { Box, ExternalLink } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Swatch } from '../../components/Swatch'
import type { Confidence, LookItem } from '../../types/analysis'
import { GarmentThumbnail } from './GarmentThumbnail'
import { formatCheckDate, formatKzt } from './labels'

const CONFIDENCE_LABELS: Record<Confidence, string> = {
  high: 'точно подходит',
  medium: 'может сидеть неидеально',
  low: 'плохо подходит',
}

/** Фактура Poly Haven (CC0) поверх цвета — заменяет фото товара, которые копировать нельзя. */
const CARD_TEXTURE = 'url(/textures/fabric-knit-rough.jpg)'

/** Градиент «складок» поверх цвета вещи. */
const FOLDS =
  'linear-gradient(100deg, rgba(0,0,0,0.10), transparent 28%, rgba(255,255,255,0.10) 52%, transparent 70%, rgba(0,0,0,0.12))'

/**
 * Карточка вещи: вместо фото магазина (они защищены авторским правом) — миниатюра из нашей
 * 3D-модели вещи; пока она рисуется или если 3D недоступно — полотно цвета вещи.
 */
export function ItemCard({ item }: { item: LookItem }) {
  const { product } = item
  return (
    <li className="group flex flex-col">
      <div
        className="relative aspect-[4/5] overflow-hidden rounded-lg"
        style={{ backgroundColor: product.color_hex }}
      >
        {/* Мягкие складки светом и тенью: полотно читается как ткань при любом цвете. */}
        <div aria-hidden className="absolute inset-0" style={{ backgroundImage: FOLDS }} />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 rounded-lg ring-1 ring-black/[0.06] ring-inset"
        />
        <div
          aria-hidden
          className="absolute inset-0 opacity-30 mix-blend-overlay transition-transform duration-[1200ms] ease-(--ease-soft) group-hover:scale-110"
          style={{ backgroundImage: CARD_TEXTURE, backgroundSize: '160px', filter: 'contrast(9)' }}
        />
        <GarmentThumbnail
          product={product}
          className="transition-transform duration-[1200ms] ease-(--ease-soft) group-hover:scale-105"
        />
        <span className="absolute top-3 left-3 rounded-sm bg-white/90 px-2 py-1 text-[10px] font-medium tracking-[0.18em] text-ink uppercase backdrop-blur">
          {product.brand}
        </span>
        <Link
          to={`/fitting/${product.id}`}
          className="absolute inset-x-3 bottom-3 inline-flex items-center justify-center gap-2 rounded-md bg-white py-3 text-sm font-medium text-ink transition duration-500 ease-(--ease-soft) hover:bg-ink hover:text-white md:translate-y-3 md:opacity-0 md:group-hover:translate-y-0 md:group-hover:opacity-100 md:focus-visible:translate-y-0 md:focus-visible:opacity-100"
        >
          Примерить в 3D <Box className="h-4 w-4" strokeWidth={1.6} aria-hidden />
        </Link>
      </div>
      <div className="min-w-0 flex-1 space-y-2 pt-4">
        <div className="flex items-start justify-between gap-3">
          <p className="font-medium tracking-[-0.01em]">{product.title}</p>
          <span className="shrink-0 font-semibold tabular-nums">
            {formatKzt(product.price_kzt)}
          </span>
        </div>
        {/* Цена собрана вручную или скриптом сверки на дату проверки, актуальная — в магазине. */}
        <p className="text-xs text-stone">
          {product.in_stock === false ? (
            <span className="mr-2 rounded-sm bg-ink px-1.5 py-0.5 font-medium text-white">
              Нет в наличии
            </span>
          ) : null}
          Цена на {formatCheckDate(product.collected_at)}, актуальная — в магазине
        </p>
        <p className="flex items-center gap-2 text-sm text-stone">
          <Swatch color={product.color_hex} label={product.color_name} size="sm" />
          {product.color_name} · {product.store}
        </p>
        <p className="text-sm">
          Размер <strong>{item.recommended_size}</strong> —{' '}
          <span className={item.size_confidence === 'high' ? 'text-ink' : 'text-stone'}>
            {CONFIDENCE_LABELS[item.size_confidence]}
          </span>
        </p>
        {item.size_confidence !== 'high' && <p className="text-xs text-stone">{item.size_note}</p>}
        <a
          href={product.product_url}
          target="_blank"
          rel="noopener noreferrer"
          className="link-underline inline-flex items-center gap-1 text-sm"
        >
          В магазин <ExternalLink className="h-3 w-3" aria-hidden />
        </a>
      </div>
    </li>
  )
}
