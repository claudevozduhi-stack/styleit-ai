// Компактная карточка готового образа под капсулой; по клику открывается весь образ.
import { Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Swatch } from '../../components/Swatch'
import { GarmentThumbnail } from './GarmentThumbnail'
import { ITEM_FORMS, formatKzt, pluralRu } from './labels'
import { scorePercent, type Outfit } from './outfits'

/**
 * Карточка-ссылка: вещи образа рядом (3D-миниатюры поверх полос их цветов), название,
 * цена, оценка и сильные стороны образа.
 */
export function OutfitCard({ outfit }: { outfit: Outfit }) {
  return (
    <li>
      <Link
        to={`/looks/${outfit.id}`}
        aria-label={`Открыть образ «${outfit.title}»`}
        className="group card block h-full overflow-hidden transition duration-500 ease-(--ease-soft) hover:-translate-y-1 hover:border-ink"
      >
        <div aria-hidden className="flex h-36 border-b border-line">
          {outfit.items.map((item) => (
            <span
              key={item.product.id}
              className="relative flex-1 transition-[flex-grow] duration-700 ease-(--ease-soft) group-hover:first:flex-[1.6]"
              style={{ backgroundColor: item.product.color_hex }}
            >
              <GarmentThumbnail product={item.product} className="p-1" />
            </span>
          ))}
        </div>
        <div className="space-y-3 p-5">
          <div className="flex items-start justify-between gap-2">
            <p className="text-lg font-semibold tracking-[-0.02em]">{outfit.title}</p>
            <span className="shrink-0 rounded-sm bg-ink px-2 py-0.5 text-xs font-medium text-white tabular-nums">
              {scorePercent(outfit.score)}%
            </span>
          </div>
          <div className="flex gap-1.5">
            {outfit.items.map((item) => (
              <Swatch
                key={item.product.id}
                size="sm"
                color={item.product.color_hex}
                label={`${item.product.title}, ${item.product.color_name}`}
              />
            ))}
          </div>
          <p className="text-sm text-graphite">
            {pluralRu(outfit.items.length, ITEM_FORMS)} · {formatKzt(outfit.totalKzt)}
          </p>
          {outfit.reasons.length > 0 && (
            <p className="flex items-center gap-1.5 text-xs text-stone">
              {outfit.fromStylist && <Sparkles className="h-3 w-3" aria-hidden />}
              {outfit.reasons.join(' · ')}
            </p>
          )}
        </div>
      </Link>
    </li>
  )
}
