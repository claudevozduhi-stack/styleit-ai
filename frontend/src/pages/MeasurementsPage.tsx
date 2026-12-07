// Форма мерок. Данные проверяются и сохраняются только в браузере.
import { useState, type FormEvent } from 'react'
import { ArrowRight, Check } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import {
  loadHairColor,
  loadHairStyle,
  loadMeasurements,
  saveHairStyle,
  saveMeasurements,
} from '../storage/localStore'
import { resolveHairStyle, type HairStyleId } from '../features/avatar/hairStyles'
import { HairstylePicker } from '../features/measurements/HairstylePicker'
import {
  FIELDS,
  toFormValues,
  validateForm,
  type FormValues,
  type NumericKey,
} from '../features/measurements/form'
import { SizeQuickPick } from '../features/measurements/SizeQuickPick'
import {
  PRESET_KEYS,
  presetFormValues,
  presetHint,
  type PresetKey,
  type SizeLabel,
} from '../features/measurements/sizePresets'
import type { BodyGender } from '../types/body'
import { PageHeader } from '../components/PageHeader'

/** Является ли поле формы одним из обхватов, которые заполняет быстрый выбор размера. */
function isPresetKey(key: NumericKey): key is PresetKey {
  return (PRESET_KEYS as readonly NumericKey[]).includes(key)
}

/** Адрес следующего шага после мерок. */
const COLOR_TYPE_PATH = '/color-type'

/** Страница ввода мерок. */
export function MeasurementsPage() {
  const navigate = useNavigate()
  const saved = loadMeasurements()
  const [gender, setGender] = useState<BodyGender>(saved?.gender ?? 'female')
  // Причёска хранится сразу при выборе; у другой фигуры показывается её причёска по умолчанию.
  const [hairStyleId, setHairStyleId] = useState<string | null>(loadHairStyle)
  const [hairColor] = useState(loadHairColor)
  const [values, setValues] = useState<FormValues>(() => toFormValues(saved))
  const [errors, setErrors] = useState<Partial<Record<NumericKey, string>>>({})
  // «Сохранено» на кнопке, пока мерки не поменяли после сохранения.
  const [justSaved, setJustSaved] = useState(false)
  const [storageWarning, setStorageWarning] = useState(false)
  const [selectedSize, setSelectedSize] = useState<SizeLabel | null>(null)

  /** Заполняет обхваты типичными значениями размера; остальные поля не трогает. */
  function applySize(nextGender: BodyGender, size: SizeLabel) {
    setValues((current) => ({ ...current, ...presetFormValues(nextGender, size) }))
    setJustSaved(false)
    setErrors((current) => {
      const rest = { ...current }
      for (const key of PRESET_KEYS) delete rest[key]
      return rest
    })
  }

  function handleSizeSelect(size: SizeLabel) {
    setSelectedSize(size)
    applySize(gender, size)
  }

  // При смене фигуры уже выбранный размер пересчитывается по таблице другого пола.
  function handleGenderChange(nextGender: BodyGender) {
    setGender(nextGender)
    setJustSaved(false)
    if (selectedSize !== null) applySize(nextGender, selectedSize)
  }

  function handleHairSelect(id: HairStyleId) {
    setHairStyleId(id)
    saveHairStyle(id)
  }

  /** Проверяет и сохраняет мерки; true — мерки верные (даже если браузер запретил запись). */
  function saveForm(): boolean {
    // Об успехе говорит сама кнопка («Сохранено»); текст под кнопками — только если браузер
    // запретил запись, иначе человек не узнал бы, что мерки пропадут.
    const result = validateForm(gender, values)
    if ('errors' in result) {
      setErrors(result.errors)
      setJustSaved(false)
      setStorageWarning(false)
      return false
    }
    setErrors({})
    const stored = saveMeasurements(result.measurements)
    setJustSaved(true)
    setStorageWarning(!stored)
    return true
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    saveForm()
  }

  /**
   * «Дальше»: сохраняет мерки и открывает цветотип (порядок: мерки → цветотип → стиль);
   * при ошибках остаётся на месте.
   */
  function handleNext() {
    if (saveForm()) navigate(COLOR_TYPE_PATH)
  }

  return (
    <section>
      <PageHeader eyebrow="Шаг 01 · Мерки" title="Ваши мерки">
        <p>Мерки хранятся только в этом браузере.</p>
      </PageHeader>
      <form onSubmit={handleSubmit} noValidate className="max-w-3xl space-y-10">
        <SizeQuickPick
          gender={gender}
          selectedSize={selectedSize}
          onGenderChange={handleGenderChange}
          onSizeSelect={handleSizeSelect}
        />
        <HairstylePicker
          gender={gender}
          selected={resolveHairStyle(gender, hairStyleId).id}
          onSelect={handleHairSelect}
          hairColor={hairColor}
        />
        <div className="grid gap-x-6 gap-y-7 sm:grid-cols-2">
          {FIELDS.map((field) => (
            <label key={field.key} className="block">
              <span className="field-label">{field.label}</span>
              <input
                inputMode="decimal"
                name={field.key}
                value={values[field.key]}
                onChange={(event) => {
                  setValues({ ...values, [field.key]: event.target.value })
                  setJustSaved(false)
                }}
                aria-invalid={errors[field.key] !== undefined}
                className="field"
              />
              {field.hint && <span className="mt-1.5 block text-xs text-stone">{field.hint}</span>}
              {selectedSize !== null && isPresetKey(field.key) && (
                <span className="mt-1 block text-xs font-medium text-ink">
                  {presetHint(gender, selectedSize, field.key)}
                </span>
              )}
              {errors[field.key] && (
                <span className="mt-1 block text-sm text-red-600">{errors[field.key]}</span>
              )}
            </label>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-4 border-t border-line pt-8">
          {/* На телефоне кнопки — две равные колонки в одну строку. */}
          <div className="grid w-full grid-cols-2 gap-3 sm:flex sm:w-auto">
            <button type="submit" className="btn-primary px-4 sm:px-7">
              {justSaved ? (
                <>
                  <Check className="h-4 w-4" aria-hidden />
                  Сохранено
                </>
              ) : (
                'Сохранить'
              )}
            </button>
            <button
              type="button"
              onClick={handleNext}
              aria-label="Дальше: цветотип"
              className="btn-outline group px-4 sm:px-7"
            >
              {/* На телефоне подпись короче, чтобы влезть в строку; полное название — в aria-label. */}
              <span className="whitespace-nowrap">
                Дальше<span className="max-sm:hidden">: цветотип</span>
              </span>
              <ArrowRight
                className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1"
                aria-hidden
              />
            </button>
          </div>
          {storageWarning && (
            <p role="status" className="text-sm text-stone">
              Браузер запретил сохранение (приватный режим?). Мерки будут работать до закрытия
              вкладки.
            </p>
          )}
        </div>
      </form>
    </section>
  )
}
