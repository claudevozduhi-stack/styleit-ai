// Загрузка панорамы локации: фон (JPG, sRGB) и свет (HDR, линейные значения). Файлы
// лежат в frontend/public/locations и грузятся только при выборе локации.
import {
  EquirectangularReflectionMapping,
  SRGBColorSpace,
  TextureLoader,
  type Texture,
} from 'three'
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js'
import { panoramaBackgroundUrl, type PanoramaLook } from './locations'

/** Текстуры локации, готовые для сцены. */
export interface LocationAssets {
  /** Фон для «заземлённой» сферы: UV сферы совпадают с развёрткой панорамы. */
  background: Texture
  /** Панорама света: three.js сам строит из неё размытую карту отражений (PMREM). */
  lighting: Texture
}

/**
 * Загружает оба файла параллельно. Если хоть один не загрузился, бросает ошибку с понятным
 * текстом: сцена останется в студии и покажет сообщение.
 */
export async function loadLocationAssets(look: PanoramaLook): Promise<LocationAssets> {
  // Размер фона выбирается один раз при загрузке: поворот телефона не перекачивает файл.
  const backgroundUrl = panoramaBackgroundUrl(look, window.innerWidth)
  try {
    const [background, lighting] = await Promise.all([
      new TextureLoader().loadAsync(backgroundUrl),
      new HDRLoader().loadAsync(look.lightingUrl),
    ])
    background.colorSpace = SRGBColorSpace
    // Фон сильно сжат перспективой у земли: анизотропия убирает «мыло» на плитке под углом.
    background.anisotropy = 8
    lighting.mapping = EquirectangularReflectionMapping
    return { background, lighting }
  } catch (error) {
    console.error('Не удалось загрузить локацию', backgroundUrl, error)
    // Подробности уже в консоли, пользователю — понятный текст.
    throw new Error('Не удалось загрузить локацию, показываем студию.')
  }
}
