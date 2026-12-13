// Черты лица манекена поверх гладкого рельефа (avatar/faceSmoothing.ts). Один многочлен
// рельефа делает лицо плоской «маской»: скулы, подбородок и переносица пропадают, а рот и
// подбородок остаются почти так же далеко впереди, как лоб, и в профиль лицо выглядит
// «мордочкой». Здесь:
//  1) профиль многочлена выпрямляется: середина лица ниже носа не выходит вперёд линии
//     лоб — подбородок;
//  2) возвращаются крупные черты самой модели MakeHuman: отличие исходного рельефа от
//     многочлена размывается по Гауссу (сигма ≈ 1,3 см). Мелкие детали (веки, губы, ноздри)
//     при этом исчезают, а нос, глазницы, скулы и подбородок остаются мягкими намёками, как
//     у магазинного манекена.
// Расстояния — в долях расстояния между глазами (≈6 см), чтобы форма масштабировалась вместе
// с головой. Чистые функции без three.js.
import { sampleGrid, type FaceFrame, type ReliefGrid, type SmoothRelief } from './faceSmoothing'

/**
 * Профиль: опорные точки линии лоб — подбородок (v, вверх от линии глаз) и полоса, где
 * профиль выпрямляется. Между from и to середина лица не выходит вперёд линии больше чем на
 * allowance; к скулам (spreadU) выпрямление сходит на нет.
 */
const PROFILE = {
  forehead: 0.6,
  chin: -1.5,
  from: -0.15,
  to: -1.35,
  fade: 0.25,
  allowance: 0.04,
  spreadU: 0.55,
} as const
/** Размытие черт (сигма, см): крупнее век и губ, мельче носа и скул. */
const DETAIL_BLUR_CM = 1
/** Доля возвращаемых черт: чуть мягче, чем у модели, как у манекена. */
const DETAIL_SHARE = 1

/** Гауссов колокол с центром 0 и сигмой spread. */
function bell(offset: number, spread: number): number {
  return Math.exp(-(offset * offset) / (2 * spread * spread))
}

/** Плавное окно 0..1: 1 между from и to (from > to), спад за fade на краях. */
function window(v: number, from: number, to: number, fade: number): number {
  const ramp = (t: number) => {
    const clamped = Math.min(Math.max(t, 0), 1)
    return clamped * clamped * (3 - 2 * clamped)
  }
  return ramp((from + fade - v) / fade) * ramp((v - (to - fade)) / fade)
}

/**
 * Насколько середина лица (u = 0) на высоте v выступает вперёд линии лоб — подбородок
 * сверх допуска; 0, если не выступает. base — глубина в координатах лица (доли).
 */
export function profileExcess(base: (u: number, v: number) => number, v: number): number {
  const top = base(0, PROFILE.forehead)
  const bottom = base(0, PROFILE.chin)
  const share = (PROFILE.forehead - v) / (PROFILE.forehead - PROFILE.chin)
  const line = top + (bottom - top) * share
  return Math.max(base(0, v) - line - PROFILE.allowance, 0)
}

/** Одномерное ядро Гаусса с сигмой в клетках (радиус — три сигмы). */
function gaussianKernel(sigma: number): number[] {
  const radius = Math.ceil(sigma * 3)
  return Array.from({ length: radius * 2 + 1 }, (_, index) => bell(index - radius, sigma))
}

/**
 * Размывает сетку по Гауссу с нормировкой: пустые клетки (−∞) не участвуют, а клетка без
 * соседей с данными остаётся пустой. Два прохода — по строкам и по столбцам.
 */
export function blurGrid(grid: ReliefGrid, sigmaCm: number): ReliefGrid {
  const kernel = gaussianKernel(sigmaCm / grid.cell)
  const radius = (kernel.length - 1) / 2
  let values = grid.depth
  let weights = new Float64Array(values.length).map((_, i) =>
    Number.isFinite(values[i] as number) ? 1 : 0,
  )
  for (const [stepColumn, stepRow] of [
    [1, 0],
    [0, 1],
  ] as const) {
    const nextValues = new Float64Array(values.length)
    const nextWeights = new Float64Array(values.length)
    for (let row = 0; row < grid.rows; row += 1) {
      for (let column = 0; column < grid.columns; column += 1) {
        let sum = 0
        let total = 0
        kernel.forEach((factor, offset) => {
          const c = column + (offset - radius) * stepColumn
          const r = row + (offset - radius) * stepRow
          if (c < 0 || r < 0 || c >= grid.columns || r >= grid.rows) return
          const weight = (weights[r * grid.columns + c] as number) * factor
          if (weight <= 0) return
          sum += weight * (values[r * grid.columns + c] as number)
          total += weight
        })
        const index = row * grid.columns + column
        nextValues[index] = total > 0 ? sum / total : 0
        nextWeights[index] = total
      }
    }
    values = nextValues
    weights = nextWeights
  }
  const depth = values.map((value, i) => ((weights[i] as number) > 1e-6 ? value : -Infinity))
  return { ...grid, depth }
}

/**
 * Крупные черты лица: размытая разница между исходным рельефом и гладким многочленом (см).
 * Клетки без исходного рельефа пустые.
 */
export function faceDetail(relief: ReliefGrid, smooth: SmoothRelief): ReliefGrid {
  const depth = relief.depth.map((value, index) => {
    if (!Number.isFinite(value)) return -Infinity
    const x = relief.originX + (index % relief.columns) * relief.cell
    const y = relief.originY + Math.floor(index / relief.columns) * relief.cell
    return value - smooth.depth(x, y)
  })
  return blurGrid({ ...relief, depth }, DETAIL_BLUR_CM)
}

/**
 * Рельеф манекена: многочлен с выпрямленным профилем плюс мягкие черты detail (из
 * faceDetail). Наклон считается разностями через клетку сетки черт: так нормали гладкие и
 * совпадают с формой.
 */
export function sculptRelief(
  smooth: SmoothRelief,
  frame: FaceFrame,
  detail: ReliefGrid,
): SmoothRelief {
  const [middleX, middleY, middleZ] = frame.middle
  const base = (u: number, v: number) =>
    (smooth.depth(middleX + u * frame.gap, middleY + v * frame.gap) - middleZ) / frame.gap
  const depth = (x: number, y: number) => {
    const u = (x - middleX) / frame.gap
    const v = (y - middleY) / frame.gap
    const straighten =
      profileExcess(base, v) *
      window(v, PROFILE.from, PROFILE.to, PROFILE.fade) *
      bell(u, PROFILE.spreadU)
    const features = sampleGrid(detail, x, y) ?? 0
    return smooth.depth(x, y) - frame.gap * straighten + DETAIL_SHARE * features
  }
  const step = detail.cell
  return {
    depth,
    slope: (x, y) => [
      (depth(x + step, y) - depth(x - step, y)) / (2 * step),
      (depth(x, y + step) - depth(x, y - step)) / (2 * step),
    ],
  }
}
