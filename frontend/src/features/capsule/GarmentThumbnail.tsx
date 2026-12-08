// Миниатюра вещи из нашей 3D-модели вместо фото магазина (фото защищены авторским правом).
import type { Product } from '../../types/catalog'
import { useGarmentThumbnail } from './thumbnailStore'

/**
 * Картинка вещи на светлом фоне поверх цветной заливки карточки. Пока картинка рисуется
 * (или если 3D недоступно), не выводит ничего: видна заливка цветом вещи.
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
    <img
      src={url}
      alt={`${product.title}, ${product.color_name}`}
      draggable={false}
      className={`animate-fade-in absolute inset-0 h-full w-full bg-mist object-contain ${className}`}
    />
  )
}
