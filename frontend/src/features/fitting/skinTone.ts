// Тон кожи 3D-человека на выбор: цвет кожи, губ, бровей, волос и радужки глаз.
// Выбор хранится только в браузере (storage/localStore.ts) и не уходит на сервер.

/** Вариант тона кожи. */
export type SkinTone = 'fair' | 'light' | 'medium' | 'tan' | 'deep'

/** Цвета одного тона (sRGB). */
export interface SkinLook {
  /** Подпись для интерфейса. */
  label: string
  /** Основной цвет кожи. */
  skin: string
  /** Цвет губ: чуть темнее и краснее кожи, без эффекта помады. */
  lips: string
  /** Цвет бровей. */
  brows: string
  /** Цвет волос: в тон бровям, чуть светлее — на волосах больше бликов. */
  hair: string
  /** Цвет радужки. */
  iris: string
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
    lips: '#d39990',
    brows: '#6b4f3a',
    hair: '#7a5a40',
    iris: '#5f7a8a',
  },
  light: {
    label: 'Светло-средняя',
    skin: '#dcae8c',
    lips: '#c58475',
    brows: '#3f2c20',
    hair: '#4a3325',
    iris: '#6e4c30',
  },
  medium: {
    label: 'Средняя',
    skin: '#c38e68',
    lips: '#af6c5b',
    brows: '#2e2119',
    hair: '#33241b',
    iris: '#4c311e',
  },
  tan: {
    label: 'Смуглая',
    skin: '#9c6b4a',
    lips: '#895544',
    brows: '#1f1713',
    hair: '#241a15',
    iris: '#3a2417',
  },
  deep: {
    label: 'Тёмная',
    skin: '#6b4633',
    lips: '#60392c',
    brows: '#151110',
    hair: '#1a1513',
    iris: '#25170f',
  },
}

/** Проверка значения из хранилища: старое или повреждённое значение не ломает сцену. */
export function isSkinTone(value: unknown): value is SkinTone {
  return typeof value === 'string' && (SKIN_TONE_ORDER as readonly string[]).includes(value)
}
