// Тон кожи 3D-человека на выбор: цвет кожи, губ, бровей и радужки глаз.
// Выбор хранится только в браузере (storage/localStore.ts) и не уходит на сервер.

/** Вариант тона кожи. */
export type SkinTone = 'fair' | 'light' | 'medium' | 'tan' | 'deep'

/** Цвета одного тона (sRGB). */
export interface SkinLook {
  /** Подпись для интерфейса. */
  label: string
  /** Основной цвет кожи. */
  skin: string
  /** Цвет губ: темнее и краснее кожи. */
  lips: string
  /** Цвет бровей. */
  brows: string
  /** Цвет радужки. */
  iris: string
}

/** Порядок вариантов в переключателе, от светлого к тёмному. */
export const SKIN_TONE_ORDER: readonly SkinTone[] = ['fair', 'light', 'medium', 'tan', 'deep']

/** Тон по умолчанию: средне-светлый. */
export const DEFAULT_SKIN_TONE: SkinTone = 'light'

/** Естественные тона: оттенки подобраны по фото кожи при дневном свете, без насыщенных цветов. */
export const SKIN_TONES: Record<SkinTone, SkinLook> = {
  fair: { label: 'Светлая', skin: '#eac9b0', lips: '#c98582', brows: '#6b4f3a', iris: '#5f7a8a' },
  light: {
    label: 'Светло-средняя',
    skin: '#dcae8c',
    lips: '#bb726b',
    brows: '#3f2c20',
    iris: '#6e4c30',
  },
  medium: { label: 'Средняя', skin: '#c38e68', lips: '#a65e55', brows: '#2e2119', iris: '#4c311e' },
  tan: { label: 'Смуглая', skin: '#9c6b4a', lips: '#814b41', brows: '#1f1713', iris: '#3a2417' },
  deep: { label: 'Тёмная', skin: '#6b4633', lips: '#5c3429', brows: '#151110', iris: '#25170f' },
}

/** Проверка значения из хранилища: старое или повреждённое значение не ломает сцену. */
export function isSkinTone(value: unknown): value is SkinTone {
  return typeof value === 'string' && (SKIN_TONE_ORDER as readonly string[]).includes(value)
}
