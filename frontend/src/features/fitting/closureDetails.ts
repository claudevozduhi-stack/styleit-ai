// Застёжки по середине переда: молния во всю длину или короткая у горловины, планка с
// пуговицами, планка с металлическими кнопками. Рисуются по поверхности ткани, как швы.
import type { MeshData, Rgb } from '../avatar/loft'
import { patternCanvas, patternPath, type PatternCanvas } from './patternCanvas'
import { SEAM_LINE, addLine, stitchLine, type LineStyle, type TrimBuffer } from './seams'
import type { Closure } from './titleDetails'
import { frontLength, tint, vertical } from './trimHelpers'
import { addButton } from './trimShapes'

/** Цвет металла молнии и кнопок (sRGB). */
export const ZIP_METAL: Rgb = [0.66, 0.66, 0.68]

/** Длина короткой молнии у горловины, см. */
const QUARTER_ZIP_CM = 16
/** Пуговицы: первая от горловины, шаг и радиус, см. Кнопки — реже и меньше. */
const BUTTON_START_CM = 2.5
const BUTTON_STEP_CM = 7.5
const BUTTON_RADIUS_CM = 0.6
const SNAP_STEP_CM = 9
const SNAP_RADIUS_CM = 0.55

/** Молния от горловины длиной lengthCm: тесьма, зубцы, бегунок, отстрочка. */
function addZip(buffer: TrimBuffer, canvas: PatternCanvas, lengthCm: number): void {
  const line = vertical(0, 0.5, lengthCm - 0.5)
  const tape: LineStyle = {
    ...SEAM_LINE,
    widthCm: 1.2,
    liftCm: 0.06,
    color: (fabric) => tint(fabric, -0.55),
  }
  const teeth: LineStyle = {
    widthCm: 0.55,
    dashCm: 0.2,
    gapCm: 0.12,
    liftCm: 0.12,
    color: () => ZIP_METAL,
  }
  addLine(buffer, patternPath(canvas, canvas.front, line), tape)
  addLine(buffer, patternPath(canvas, canvas.front, line), teeth)
  const puller: LineStyle = {
    widthCm: 0.9,
    dashCm: Infinity,
    gapCm: 0,
    liftCm: 0.25,
    color: () => ZIP_METAL,
  }
  addLine(buffer, patternPath(canvas, canvas.front, vertical(0, 1.2, 4.2)), puller)
  for (const side of [-1, 1]) {
    addLine(
      buffer,
      patternPath(canvas, canvas.front, vertical(side * 1.3, 0.4, lengthCm - 0.4)),
      stitchLine(false),
    )
  }
  // Низ короткой молнии: поперечная закрепка.
  if (lengthCm < frontLength(canvas) - 1) {
    addLine(
      buffer,
      patternPath(canvas, canvas.front, [
        [-1.3, lengthCm - 0.4],
        [1.3, lengthCm - 0.4],
      ]),
      stitchLine(false),
    )
  }
}

/**
 * Планка: край планки (шов) и строчка по нему, на ней — пуговицы или кнопки с шагом
 * step. Кнопки металлические, пуговицы — темнее или светлее ткани.
 */
function addPlacket(
  buffer: TrimBuffer,
  canvas: PatternCanvas,
  step: number,
  radius: number,
  metal: boolean,
): void {
  const length = frontLength(canvas)
  addLine(buffer, patternPath(canvas, canvas.front, vertical(1.6, 0.3, length - 0.4)), SEAM_LINE)
  addLine(
    buffer,
    patternPath(canvas, canvas.front, vertical(1.3, 0.3, length - 0.4)),
    stitchLine(false),
  )
  for (let distance = BUTTON_START_CM; distance < length - 3; distance += step) {
    const [point] = patternPath(canvas, canvas.front, vertical(0, distance, distance))
    if (!point) continue
    const color = metal ? ZIP_METAL : tint(point.color, point.color[0] < 0.5 ? 0.4 : -0.3)
    addButton(buffer, point, radius, color)
  }
}

/** Застёжка closure по середине переда туловищной детали. */
export function addClosure(buffer: TrimBuffer, mesh: MeshData, closure: Closure): void {
  if (!mesh.layout || closure === 'none') return
  const canvas = patternCanvas(mesh, mesh.layout, 'top')
  if (closure === 'zip') addZip(buffer, canvas, frontLength(canvas))
  else if (closure === 'quarterZip') addZip(buffer, canvas, QUARTER_ZIP_CM)
  else if (closure === 'buttons')
    addPlacket(buffer, canvas, BUTTON_STEP_CM, BUTTON_RADIUS_CM, false)
  else addPlacket(buffer, canvas, SNAP_STEP_CM, SNAP_RADIUS_CM, true)
}
