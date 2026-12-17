// Единственная точка доступа к localStorage.
// Все данные пользователя живут только здесь, на его устройстве, и не уходят на сервер на хранение.
import { DEFAULT_SKIN_TONE, isSkinTone, type SkinTone } from '../features/fitting/skinTone'
import {
  DEFAULT_LOCATION,
  isFittingLocation,
  type FittingLocation,
} from '../features/fitting/locations'
import { isHairStyleId, type HairStyleId } from '../features/avatar/hairStyles'
import type { Capsule, ColorAnalysis, Occasion } from '../types/analysis'
import type { Style } from '../types/catalog'
import type { CapsuleParams } from '../types/lookAi'
import { MEASUREMENT_LIMITS, type Measurements } from '../types/body'

/** Префикс ключей, чтобы «Удалить мои данные» стирало всё наше и ничего чужого. */
const PREFIX = 'styleit:'
const MEASUREMENTS_KEY = `${PREFIX}measurements`
const COLOR_TYPE_KEY = `${PREFIX}color-type`
const CAPSULE_KEY = `${PREFIX}capsule`
const CAPSULE_PARAMS_KEY = `${PREFIX}capsule-params`
const CLIENT_ID_KEY = `${PREFIX}client-id`
const SKIN_TONE_KEY = `${PREFIX}skin-tone`
const FITTING_LOCATION_KEY = `${PREFIX}fitting-location`
const HAIR_STYLE_KEY = `${PREFIX}hairstyle`
const HAIR_COLOR_KEY = `${PREFIX}hair-color`

/** Безопасно читает значение: в приватном режиме или при запрете хранилища вернёт null. */
function readRaw(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

/** Безопасно записывает значение. Возвращает false, если браузер запретил запись. */
function writeRaw(key: string, value: string): boolean {
  try {
    window.localStorage.setItem(key, value)
    return true
  } catch {
    return false
  }
}

/** Проверяет, что число попадает в допустимый диапазон мерки. */
function inRange(value: unknown, limits: { min: number; max: number }): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= limits.min &&
    value <= limits.max
  )
}

/** Проверяет объект из хранилища: повреждённые или старые данные не должны ломать приложение. */
export function isValidMeasurements(value: unknown): value is Measurements {
  if (typeof value !== 'object' || value === null) return false
  const m = value as Record<string, unknown>
  if (m.gender !== 'female' && m.gender !== 'male') return false
  const required = ['heightCm', 'weightKg', 'chestCm', 'waistCm', 'hipsCm'] as const
  if (!required.every((key) => inRange(m[key], MEASUREMENT_LIMITS[key]))) return false
  const optional = ['shouldersCm', 'inseamCm', 'shoeSizeEu'] as const
  return optional.every((key) => m[key] === undefined || inRange(m[key], MEASUREMENT_LIMITS[key]))
}

/** Загружает сохранённые мерки или null, если их нет или они повреждены. */
export function loadMeasurements(): Measurements | null {
  const raw = readRaw(MEASUREMENTS_KEY)
  if (raw === null) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    return isValidMeasurements(parsed) ? parsed : null
  } catch {
    return null
  }
}

/** Сохраняет мерки на устройстве. Возвращает false, если браузер запретил запись. */
export function saveMeasurements(measurements: Measurements): boolean {
  return writeRaw(MEASUREMENTS_KEY, JSON.stringify(measurements))
}

/** Читает JSON-объект; при ошибке разбора или проверки возвращает null. */
function readJson<T>(key: string, isValid: (value: unknown) => value is T): T | null {
  const raw = readRaw(key)
  if (raw === null) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    return isValid(parsed) ? parsed : null
  } catch {
    return null
  }
}

function isColorAnalysis(value: unknown): value is ColorAnalysis {
  const v = value as Partial<ColorAnalysis> | null
  return typeof v?.season === 'string' && Array.isArray(v.palette_hex)
}

function isCapsule(value: unknown): value is Capsule {
  const v = value as Partial<Capsule> | null
  return Array.isArray(v?.looks) && typeof v?.estimate === 'object'
}

/** Цветотип, определённый по анкете. */
export function loadColorType(): ColorAnalysis | null {
  return readJson(COLOR_TYPE_KEY, isColorAnalysis)
}

export function saveColorType(colorType: ColorAnalysis): boolean {
  return writeRaw(COLOR_TYPE_KEY, JSON.stringify(colorType))
}

/** Последняя собранная капсула — чтобы не тратить бесплатный лимит при перезагрузке страницы. */
export function loadCapsule(): Capsule | null {
  return readJson(CAPSULE_KEY, isCapsule)
}

export function saveCapsule(capsule: Capsule): boolean {
  return writeRaw(CAPSULE_KEY, JSON.stringify(capsule))
}

const STYLES: readonly Style[] = ['casual', 'office', 'sport', 'evening', 'street']
const OCCASIONS: readonly Occasion[] = ['everyday', 'work', 'study', 'date', 'party', 'travel']

function isCapsuleParams(value: unknown): value is CapsuleParams {
  const v = value as Partial<CapsuleParams> | null
  return STYLES.includes(v?.style as Style) && OCCASIONS.includes(v?.occasion as Occasion)
}

/** Стиль и повод последней капсулы — для ИИ-замены и разбора образа. */
export function loadCapsuleParams(): CapsuleParams | null {
  return readJson(CAPSULE_PARAMS_KEY, isCapsuleParams)
}

export function saveCapsuleParams(params: CapsuleParams): boolean {
  return writeRaw(CAPSULE_PARAMS_KEY, JSON.stringify(params))
}

/** Выбранный тон кожи 3D-человека; если его нет или он повреждён — тон по умолчанию. */
export function loadSkinTone(): SkinTone {
  return readJson(SKIN_TONE_KEY, isSkinTone) ?? DEFAULT_SKIN_TONE
}

export function saveSkinTone(tone: SkinTone): boolean {
  return writeRaw(SKIN_TONE_KEY, JSON.stringify(tone))
}

/** Выбранная локация примерки; если её нет или она повреждена — студия. */
export function loadFittingLocation(): FittingLocation {
  return readJson(FITTING_LOCATION_KEY, isFittingLocation) ?? DEFAULT_LOCATION
}

export function saveFittingLocation(location: FittingLocation): boolean {
  return writeRaw(FITTING_LOCATION_KEY, JSON.stringify(location))
}

/**
 * Анонимный ID браузера для суточного лимита. Случайный UUID, не связан с личностью.
 * Если хранилище недоступно, ID живёт до закрытия вкладки.
 */
let sessionClientId: string | null = null
export function getClientId(): string {
  const saved = readRaw(CLIENT_ID_KEY)
  if (saved) return saved
  sessionClientId ??= crypto.randomUUID()
  writeRaw(CLIENT_ID_KEY, sessionClientId)
  return sessionClientId
}

/** Удаляет все данные StyleIt из браузера: мерки, цветотип, образы, тон кожи и локацию примерки. */
export function clearAllUserData(): void {
  try {
    const keys: string[] = []
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i)
      if (key?.startsWith(PREFIX)) keys.push(key)
    }
    keys.forEach((key) => window.localStorage.removeItem(key))
  } catch {
    // Хранилище недоступно — значит, и удалять нечего.
  }
}

/** Выбранная причёска 3D-фигуры или null, если её ещё не выбирали (или значение повреждено). */
export function loadHairStyle(): HairStyleId | null {
  return readJson(HAIR_STYLE_KEY, isHairStyleId)
}

export function saveHairStyle(id: HairStyleId): boolean {
  return writeRaw(HAIR_STYLE_KEY, JSON.stringify(id))
}

/** Цвет волос «#rrggbb» из анкеты цветотипа. */
function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
}

/** Цвет волос из анкеты цветотипа или null, если цветотип ещё не определяли. */
export function loadHairColor(): string | null {
  return readJson(HAIR_COLOR_KEY, isHexColor)
}

export function saveHairColor(hex: string): boolean {
  return writeRaw(HAIR_COLOR_KEY, JSON.stringify(hex))
}
