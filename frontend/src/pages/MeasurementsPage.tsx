// Форма мерок. Данные проверяются и сохраняются только в браузере.
import { useState, type FormEvent } from 'react'
import { ArrowRight } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { ColorTypePanel } from '../components/ColorTypePanel'
import { loadColorType, loadMeasurements, saveMeasurements } from '../storage/localStore'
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

/** Страница ввода мерок. */
export function MeasurementsPage() {
  const navigate = useNavigate()
  const saved = loadMeasurements()
  const colorType = loadColorType()
  const [gender, setGender] = useState<BodyGender>(saved?.gender ?? 'female')
  const [values, setValues] = useState<FormValues>(() => toFormValues(saved))
  const [errors, setErrors] = useState<Partial<Record<NumericKey, string>>>({})
  const [status, setStatus] = useState<string | null>(null)
  const [selectedSize, setSelectedSize] = useState<SizeLabel | null>(null)

  /** Заполняет обхваты типичными значениями размера; остальные поля не трогает. */
  function applySize(nextGender: BodyGender, size: SizeLabel) {
    setValues((current) => ({ ...current, ...presetFormValues(nextGender, size) }))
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
    if (selectedSize !== null) applySize(nextGender, selectedSize)
  }

  /** Проверяет и сохраняет мерки; true — мерки верные (даже если браузер запретил запись). */
  function saveForm(): boolean {
    const result = validateForm(gender, values)
    if ('errors' in result) {
      setErrors(result.errors)
      setStatus(null)
      return false
    }
    setErrors({})
    setStatus(
      saveMeasurements(result.measurements)
        ? 'Мерки сохранены на этом устройстве.'
        : 'Браузер запретил сохранение (приватный режим?). Мерки будут работать до закрытия вкладки.',
    )
    return true
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    saveForm()
  }

  /** «Дальше»: сохраняет мерки и открывает следующий шаг; при ошибках остаётся на месте. */
  function handleNext() {
    if (saveForm()) navigate('/style')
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
        <div className="grid gap-x-6 gap-y-7 sm:grid-cols-2">
          {FIELDS.map((field) => (
            <label key={field.key} className="block">
              <span className="field-label">{field.label}</span>
              <input
                inputMode="decimal"
                name={field.key}
                value={values[field.key]}
                onChange={(event) => setValues({ ...values, [field.key]: event.target.value })}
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
              Сохранить
            </button>
            <button
              type="button"
              onClick={handleNext}
              aria-label="Дальше: стиль"
              className="btn-outline group px-4 sm:px-7"
            >
              {/* На телефоне подпись короче, чтобы влезть в строку; полное название — в aria-label. */}
              <span className="whitespace-nowrap">
                Дальше<span className="max-sm:hidden">: стиль</span>
              </span>
              <ArrowRight
                className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1"
                aria-hidden
              />
            </button>
          </div>
          {status && (
            <p role="status" className="text-sm">
              {status}{' '}
              <Link to="/style" className="link-underline">
                Дальше: стиль и бюджет
              </Link>
            </p>
          )}
        </div>
        {/* Цветотип нужен со следующего шага: предлагаем его сразу после мерок, если его нет. */}
        {status && !colorType && (
          <ColorTypePanel
            colorType={null}
            reason="Это займёт минуту, без фото. ИИ подберёт капсулу в цветах, которые вам идут."
          />
        )}
      </form>
    </section>
  )
}
