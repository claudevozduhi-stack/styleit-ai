// Текстура глазного яблока, рисуется кодом: белок, радужка с радиальными волокнами и
// тёмным ободком, зрачок. Развёртка как у SphereGeometry three.js: столбцы — угол вокруг
// оси, строки — угол от полюса; строка 0 — полюс, на который смотрит зрачок.
// Чистая функция без three.js и canvas (работает и в тестах).

/** Размер текстуры: по окружности и от полюса до полюса. */
export const EYE_TEXTURE_WIDTH = 256
export const EYE_TEXTURE_HEIGHT = 128

/**
 * Угловые радиусы (доля от π) по анатомии глаза взрослого: глазное яблоко ~24 мм,
 * радужка ~11,7 мм, зрачок при дневном свете ~3,5 мм.
 */
const PUPIL_EDGE = 0.048
const IRIS_EDGE = 0.162
/** Ширина тёмного ободка радужки (лимба) и размытие его внешнего края (доля π). */
const LIMBUS_WIDTH = 0.025
const LIMBUS_BLUR = 0.012

type Rgb = readonly [number, number, number]

/** Детерминированный псевдослучайный шум 0..1 по целому числу. */
function hash(value: number): number {
  const x = Math.sin(value * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

/** Плавная ступенька 0..1. */
function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(Math.max((x - edge0) / (edge1 - edge0), 0), 1)
  return t * t * (3 - 2 * t)
}

/** Смешивание цветов. */
function mix(a: Rgb, b: Rgb, t: number): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
}

/** Шум волокон радужки по столбцу: плавный, повторяется по окружности без шва. */
function fiber(column: number): number {
  const count = 48
  const position = (column / EYE_TEXTURE_WIDTH) * count
  const index = Math.floor(position)
  const t = position - index
  return hash(index % count) * (1 - t) + hash((index + 1) % count) * t
}

/** Цвет радужки в точке: волокна, светлое кольцо у зрачка, тёмный лимб. */
function irisColor(iris: Rgb, column: number, angle: number): Rgb {
  const radial = (angle - PUPIL_EDGE) / (IRIS_EDGE - PUPIL_EDGE)
  const fibers = 0.75 + 0.5 * fiber(column) * (0.6 + 0.4 * hash(column))
  const collarette = 1 + 0.35 * (1 - smoothstep(0.1, 0.45, radial))
  let color: Rgb = [
    iris[0] * fibers * collarette,
    iris[1] * fibers * collarette,
    iris[2] * fibers * collarette,
  ]
  const limbus = smoothstep(IRIS_EDGE - LIMBUS_WIDTH, IRIS_EDGE - 0.004, angle)
  color = mix(color, [0.06, 0.05, 0.05], limbus * 0.85)
  return color
}

/** Белок: тёплый белый, к краям чуть розовее и темнее. */
function scleraColor(angle: number, column: number): Rgb {
  const edge = smoothstep(0.2, 0.5, angle)
  const vessels = 0.04 * hash(column * 7 + Math.round(angle * 300)) * edge
  return [0.86 - 0.08 * edge, 0.82 - 0.14 * edge - vessels, 0.78 - 0.15 * edge - vessels]
}

/** Цвет пикселя по углу от полюса (доля π) и столбцу. */
function eyeColor(iris: Rgb, column: number, angle: number): Rgb {
  if (angle < PUPIL_EDGE) return [0.015, 0.012, 0.012]
  const pupilEdge = smoothstep(PUPIL_EDGE, PUPIL_EDGE + 0.006, angle)
  const inner = mix([0.015, 0.012, 0.012], irisColor(iris, column, angle), pupilEdge)
  const outside = smoothstep(IRIS_EDGE - 0.002, IRIS_EDGE + LIMBUS_BLUR, angle)
  return mix(inner, scleraColor(angle, column), outside)
}

/**
 * Пиксели RGBA (sRGB, 8 бит) текстуры глаза с радужкой цвета iris (sRGB 0..1).
 * Строка 0 — центр зрачка, строка EYE_TEXTURE_HEIGHT − 1 — задний полюс.
 */
export function eyeTexturePixels(iris: Rgb): Uint8Array {
  const pixels = new Uint8Array(EYE_TEXTURE_WIDTH * EYE_TEXTURE_HEIGHT * 4)
  for (let row = 0; row < EYE_TEXTURE_HEIGHT; row += 1) {
    const angle = (row + 0.5) / EYE_TEXTURE_HEIGHT
    for (let column = 0; column < EYE_TEXTURE_WIDTH; column += 1) {
      const color = eyeColor(iris, column, angle)
      const offset = (row * EYE_TEXTURE_WIDTH + column) * 4
      for (let channel = 0; channel < 3; channel += 1) {
        pixels[offset + channel] = Math.round(
          Math.min(Math.max(color[channel] as number, 0), 1) * 255,
        )
      }
      pixels[offset + 3] = 255
    }
  }
  return pixels
}
