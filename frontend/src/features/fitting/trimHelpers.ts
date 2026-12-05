// Общие помощники деталей вещи: цвета фурнитуры, линии выкройки, резинка и манжета.
import type { MeshData, Rgb } from '../avatar/loft'
import { patternCanvas, patternPath, type PatternCanvas, type PatternPoint } from './patternCanvas'
import { SEAM_LINE, addLine, stitchLine, type LineStyle, type TrimBuffer } from './seams'
import { columnLength, type SurfacePoint } from './surfacePath'

/** Затемнить или осветлить цвет: share > 0 — к белому, < 0 — к чёрному. */
export function tint(color: Rgb, share: number): Rgb {
  const target = share > 0 ? 1 : 0
  const amount = Math.abs(share)
  return [
    color[0] + (target - color[0]) * amount,
    color[1] + (target - color[1]) * amount,
    color[2] + (target - color[2]) * amount,
  ]
}

/** Длина детали по середине переда от края до края, см. */
export function frontLength(canvas: PatternCanvas): number {
  return columnLength(canvas.mesh, canvas.layout, Math.round(canvas.front))
}

/** Вертикальная линия выкройки на сдвиге offset от середины между расстояниями from и to. */
export function vertical(offset: number, from: number, to: number): PatternPoint[] {
  return [
    [offset, from],
    [offset, to],
  ]
}

/** Горизонтальная линия поперёк половины детали: от бокового шва до бокового шва. */
export function across(canvas: PatternCanvas, distance: number): PatternPoint[] {
  const half = canvas.quarter(distance)
  return [
    [-half, distance],
    [half, distance],
  ]
}

/** Замкнутая линия по окружности на расстоянии distance от края (через переднюю середину). */
export function around(canvas: PatternCanvas, distance: number): PatternPoint[] {
  const half = canvas.quarter(distance) * 2
  return [
    [-half, distance],
    [half, distance],
  ]
}

/** Цвет фурнитуры по ткани в начале линии. */
export function colorAt(path: SurfacePoint[]): Rgb {
  return (path[0] as SurfacePoint).color
}

/** Полоски резинки: частые неглубокие бороздки вдоль высоты. */
const RIB_LINE: LineStyle = {
  ...SEAM_LINE,
  widthCm: 0.09,
  color: (fabric) => [fabric[0] * 0.8, fabric[1] * 0.8, fabric[2] * 0.8],
}
const RIB_STEP_CM = 0.55

/** Резинка трикотажа у края edge: полоса heightCm с бороздками и шов за ней. */
export function addRib(
  buffer: TrimBuffer,
  mesh: MeshData,
  heightCm: number,
  edge: 'bottom' | 'top' = 'bottom',
): void {
  if (!mesh.layout) return
  const canvas = patternCanvas(mesh, mesh.layout, edge)
  const half = canvas.quarter(heightCm / 2) * 2
  for (let offset = -half; offset < half; offset += RIB_STEP_CM) {
    addLine(
      buffer,
      patternPath(canvas, canvas.front, vertical(offset, 0.2, heightCm - 0.2)),
      RIB_LINE,
    )
  }
  addLine(buffer, patternPath(canvas, canvas.front, around(canvas, heightCm), false), SEAM_LINE)
}

/** Манжета у края рукава: шов манжеты и строчки по ней. */
export function addCuff(buffer: TrimBuffer, mesh: MeshData, heightCm: number): void {
  if (!mesh.layout) return
  const canvas = patternCanvas(mesh, mesh.layout, 'bottom')
  addLine(buffer, patternPath(canvas, canvas.front, around(canvas, heightCm), false), SEAM_LINE)
  addLine(
    buffer,
    patternPath(canvas, canvas.front, around(canvas, heightCm - 0.5), false),
    stitchLine(false),
  )
}
