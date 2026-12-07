// Каталог причёсок 3D-фигуры: подписи для интерфейса и параметры, по которым волосы
// строятся кодом (avatar/hairMesh.ts). Все длины — в сантиметрах для головы взрослого
// с радиусом глаза 1,46 см; у других голов они масштабируются.
import type { BodyGender } from '../../types/body'

/** Идентификатор причёски. */
export type HairStyleId =
  | 'bald'
  | 'buzz'
  | 'classic'
  | 'men-medium'
  | 'men-wavy'
  | 'men-curly'
  | 'pixie'
  | 'bob'
  | 'medium'
  | 'long'
  | 'wavy'
  | 'curly'
  | 'ponytail'
  | 'bun'

/** Как строятся волосы: нет, шапка по голове, шапка с ниспадающими прядями, хвост, пучок. */
export type HairKind = 'none' | 'cap' | 'fall' | 'ponytail' | 'bun'

/** Параметры причёски. */
export interface HairStyle {
  id: HairStyleId
  label: string
  gender: BodyGender
  kind: HairKind
  /** Толщина волос на макушке и на висках/затылке. */
  crown: number
  side: number
  /** Линия роста надо лбом (над центром глаза), над ушами и на затылке (ниже глаза — минус). */
  frontLine: number
  sideLine: number
  napeLine: number
  /** Длина прядей: до какого уровня ниже центра глаза они спадают (только kind = 'fall'). */
  length: number
  /** Сколько прядей расходятся книзу (пышность), см на 10 см длины. */
  flare: number
  /** Волна: высота (см) и шаг по длине (см); кудри — мелкая частая волна с объёмом. */
  waveHeight: number
  waveStep: number
  /** Неровность кончиков, см. */
  ragged: number
}

/** Общие значения: короткая аккуратная стрижка с естественной линией роста. */
const BASE = {
  crown: 1.2,
  side: 0.7,
  frontLine: 5,
  sideLine: 2.2,
  napeLine: -6,
  length: 0,
  flare: 0,
  waveHeight: 0,
  waveStep: 6,
  ragged: 0,
} as const

/** Каталог в порядке показа в интерфейсе. */
export const HAIR_STYLES: readonly HairStyle[] = [
  {
    ...BASE,
    id: 'pixie',
    label: 'Пикси',
    gender: 'female',
    kind: 'cap',
    crown: 2.2,
    side: 1,
    frontLine: 3.2,
    napeLine: -7,
  },
  {
    ...BASE,
    id: 'bob',
    label: 'Каре',
    gender: 'female',
    kind: 'fall',
    crown: 1.4,
    side: 1.1,
    sideLine: -1,
    length: 11,
    flare: 0.4,
    ragged: 0.4,
  },
  {
    ...BASE,
    id: 'medium',
    label: 'До плеч',
    gender: 'female',
    kind: 'fall',
    crown: 1.5,
    side: 1.1,
    sideLine: -1,
    length: 24,
    flare: 0.5,
    ragged: 1,
  },
  {
    ...BASE,
    id: 'long',
    label: 'Длинные',
    gender: 'female',
    kind: 'fall',
    crown: 1.5,
    side: 1.1,
    sideLine: -1,
    length: 40,
    flare: 0.4,
    ragged: 1.6,
  },
  {
    ...BASE,
    id: 'wavy',
    label: 'Волнистые',
    gender: 'female',
    kind: 'fall',
    crown: 1.9,
    side: 1.4,
    sideLine: -1,
    length: 30,
    flare: 1.2,
    waveHeight: 0.9,
    waveStep: 7,
    ragged: 1.6,
  },
  {
    ...BASE,
    id: 'curly',
    label: 'Кудрявые',
    gender: 'female',
    kind: 'fall',
    crown: 3,
    side: 2.4,
    sideLine: -1,
    length: 22,
    flare: 2.2,
    waveHeight: 1,
    waveStep: 2.6,
    ragged: 2,
  },
  {
    ...BASE,
    id: 'ponytail',
    label: 'Хвост',
    gender: 'female',
    kind: 'ponytail',
    crown: 0.6,
    side: 0.45,
    napeLine: -6.5,
    length: 24,
  },
  {
    ...BASE,
    id: 'bun',
    label: 'Пучок',
    gender: 'female',
    kind: 'bun',
    crown: 0.6,
    side: 0.45,
    napeLine: -6.5,
  },
  { ...BASE, id: 'bald', label: 'Лысая', gender: 'male', kind: 'none' },
  { ...BASE, id: 'buzz', label: 'Ёжик', gender: 'male', kind: 'cap', crown: 0.35, side: 0.25 },
  { ...BASE, id: 'classic', label: 'Классика', gender: 'male', kind: 'cap', crown: 1.7, side: 0.6 },
  {
    ...BASE,
    id: 'men-medium',
    label: 'Средняя',
    gender: 'male',
    kind: 'cap',
    crown: 2.6,
    side: 1.6,
    frontLine: 3.6,
    sideLine: 0.5,
    napeLine: -8.5,
  },
  {
    ...BASE,
    id: 'men-wavy',
    label: 'Волнистая',
    gender: 'male',
    kind: 'cap',
    crown: 2.4,
    side: 1.4,
    frontLine: 4,
    sideLine: 1,
    napeLine: -8,
    waveHeight: 0.5,
    waveStep: 4,
  },
  {
    ...BASE,
    id: 'men-curly',
    label: 'Кудрявая',
    gender: 'male',
    kind: 'cap',
    crown: 3.2,
    side: 2,
    frontLine: 4,
    sideLine: 1.2,
    napeLine: -7.5,
    waveHeight: 0.7,
    waveStep: 2.2,
  },
]

/** Причёска по умолчанию для фигуры. */
export const DEFAULT_HAIR_STYLE: Record<BodyGender, HairStyleId> = {
  female: 'medium',
  male: 'classic',
}

/** Цвет волос, пока цветотип не определён: тёмно-русый. */
export const DEFAULT_HAIR_HEX = '#4a3324'

/** Причёски для фигуры в порядке показа. */
export function hairStylesFor(gender: BodyGender): HairStyle[] {
  return HAIR_STYLES.filter((style) => style.gender === gender)
}

/** Причёска по идентификатору; чужая для фигуры или неизвестная — причёска по умолчанию. */
export function resolveHairStyle(gender: BodyGender, id: string | null): HairStyle {
  const found = HAIR_STYLES.find((style) => style.id === id && style.gender === gender)
  const fallback = HAIR_STYLES.find((style) => style.id === DEFAULT_HAIR_STYLE[gender])
  if (!fallback) throw new Error(`Нет причёски по умолчанию для фигуры ${gender}`)
  return found ?? fallback
}

/** Проверка значения из хранилища. */
export function isHairStyleId(value: unknown): value is HairStyleId {
  return typeof value === 'string' && HAIR_STYLES.some((style) => style.id === value)
}
