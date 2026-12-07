// Тон кожи 3D-манекена на выбор: цвет кожи и волос.
// Выбор хранится только в браузере (storage/localStore.ts) и не уходит на сервер.

/** Вариант тона кожи. */
export type SkinTone = 'fair' | 'light' | 'medium' | 'tan' | 'deep'

/** Цвета одного тона (sRGB). */
export interface SkinLook {
  /** Подпись для интерфейса. */
  label: string
  /** Основной цвет кожи. */
  skin: string
  /** Цвет волос: естественный для этого тона кожи. */
  hair: string
}

/** Порядок вариантов в переключателе, от светлого к тёмному. */
export const SKIN_TONE_ORDER: readonly SkinTone[] = ['fair', 'light', 'medium', 'tan', 'deep']

/** Тон по умолчанию: средне-светлый. */
export const DEFAULT_SKIN_TONE: SkinTone = 'light'

/** Естественные тона: оттенки подобраны по фото кожи при дневном свете, без насыщенных цветов. */
export const SKIN_TONES: Record<SkinTone, SkinLook> = {
  fair: {
    label: 'Светлая',
    skin: '#eac9b0',
    hair: '#7a5a40',
  },
  light: {
    label: 'Светло-средняя',
    skin: '#dcae8c',
    hair: '#4a3325',
  },
  medium: {
    label: 'Средняя',
    skin: '#c38e68',
    hair: '#33241b',
  },
  tan: {
    label: 'Смуглая',
    skin: '#9c6b4a',
    hair: '#241a15',
  },
  deep: {
    label: 'Тёмная',
    skin: '#6b4633',
    hair: '#1a1513',
  },
}

/** Проверка значения из хранилища: старое или повреждённое значение не ломает сцену. */
export function isSkinTone(value: unknown): value is SkinTone {
  return typeof value === 'string' && (SKIN_TONE_ORDER as readonly string[]).includes(value)
}
