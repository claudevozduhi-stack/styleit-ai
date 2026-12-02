// Отделка витринного манекена на выбор: цвет и блеск покрытия, заметность стыков.
// Белые вещи на белом манекене сливаются, тёмные — на графитовом, поэтому отделку можно
// сменить; выбор хранится только в браузере (storage/localStore.ts).

/** Вариант отделки. */
export type MannequinFinish = 'white' | 'nude' | 'graphite'

/** Свойства покрытия для MeshPhysicalMaterial и затемнение канавки стыка. */
export interface FinishLook {
  /** Подпись для интерфейса. */
  label: string
  /** Цвет покрытия (sRGB). */
  hex: string
  roughness: number
  /** Сила и матовость лакового слоя. */
  clearcoat: number
  clearcoatRoughness: number
  /** Доля отражения студии. */
  envMapIntensity: number
  /** Насколько темнеет дно канавки стыка (0..1). */
  seamDarken: number
}

/** Порядок вариантов в переключателе; первый — по умолчанию. */
export const MANNEQUIN_FINISH_ORDER: readonly MannequinFinish[] = ['white', 'nude', 'graphite']

/** Вариант по умолчанию: светлый стеклопластик, как раньше. */
export const DEFAULT_FINISH: MannequinFinish = 'white'

/**
 * Белый — полуматовый стеклопластик с тонким лаком; телесный — матовый, как
 * окрашенный пластик; графит — с более заметным лаком, иначе тёмная форма не читается.
 */
export const MANNEQUIN_FINISHES: Record<MannequinFinish, FinishLook> = {
  white: {
    label: 'Белый',
    hex: '#e7e2dc',
    roughness: 0.55,
    clearcoat: 0.3,
    clearcoatRoughness: 0.4,
    envMapIntensity: 0.9,
    seamDarken: 0.5,
  },
  nude: {
    label: 'Телесный',
    hex: '#d6b89c',
    roughness: 0.72,
    clearcoat: 0.08,
    clearcoatRoughness: 0.6,
    envMapIntensity: 0.8,
    seamDarken: 0.5,
  },
  graphite: {
    label: 'Графит',
    hex: '#45474c',
    roughness: 0.42,
    clearcoat: 0.55,
    clearcoatRoughness: 0.3,
    envMapIntensity: 1.1,
    seamDarken: 0.65,
  },
}

/** Проверка значения из хранилища: старое или повреждённое значение не ломает сцену. */
export function isMannequinFinish(value: unknown): value is MannequinFinish {
  return typeof value === 'string' && (MANNEQUIN_FINISH_ORDER as readonly string[]).includes(value)
}
