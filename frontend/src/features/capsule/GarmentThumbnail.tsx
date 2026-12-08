// Миниатюра вещи в виде каталожного фото, нарисованная нашей 3D-моделью вместо фото
// магазина (фото магазинов защищены авторским правом).
import type { Product } from '../../types/catalog'
import { useGarmentThumbnail } from './thumbnailStore'

/** Мягкая тень под вещью, как на предметной съёмке на белом фоне. */
const PACKSHOT_SHADOW = '[filter:drop-shadow(0_10px_12px_rgba(0,0,0,0.14))]'

/**
 * Картинка вещи на почти белом фоне (белая вещь не сливается с ним) с мягкой тенью поверх цветной заливки карточки. Пока
 * картинка рисуется (или если 3D недоступно), не выводит ничего: видна заливка цветом вещи.
 */
export function GarmentThumbnail({
  product,
  className = '',
}: {
  product: Product
  className?: string
}) {
  const url = useGarmentThumbnail(product)
  if (!url) return null
  return (
    <div className="animate-fade-in absolute inset-0 rounded-lg bg-[#f8f8f6] ring-1 ring-black/[0.05] ring-inset">
      <img
        src={url}
        alt={`${product.title}, ${product.color_name}`}
        draggable={false}
        className={`h-full w-full object-contain ${PACKSHOT_SHADOW} ${className}`}
      />
    </div>
  )
}
