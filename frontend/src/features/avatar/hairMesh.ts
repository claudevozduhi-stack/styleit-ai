// Волосы 3D-фигуры, построенные кодом по форме головы (без внешних моделей и текстур).
// - «Шапка»: поверхность над кожей головы до линии роста волос, толще на макушке и тоньше
//   у края, как настоящая стрижка; у волнистых и кудрявых — с волнами.
// - Ниспадающие пряди (каре, до плеч, длинные): продолжают шапку вниз от висков и затылка,
//   ложатся на плечи и уходят за спину, пышнее книзу, с волной и неровными кончиками.
// Хвост и пучок — в hairExtras.ts. Чистые функции без three.js.
import type { FittedHuman } from './humanFit'
import type { HumanModel } from './humanModel'
import { AZIMUTH_STEPS, hairFrame, sphericalPoint, type HairFrame, type Vec3 } from './hairFrame'
import { bunMesh, ponytailMesh } from './hairExtras'
import { gridMesh, hash, smoothstep, type Grid, type HairMeshData } from './hairGrid'
import type { HairStyle } from './hairStyles'

/** Строки шапки от макушки до линии роста и строки прядей до кончиков. */
const CAP_ROWS = 28
const FALL_ROWS = 44
/** Отступ прядей от тела (см). */
const BODY_GAP_CM = 0.8
/** Пряди начинаются там, где «фронтальность» направления ниже этой доли (виски и дальше). */
const FALL_FRONTNESS = 0.6
/** Насколько широко волосы лежат на спине: наибольшее отклонение от середины спины (рад, ~42°). */
const BACK_SPREAD = (42 * Math.PI) / 180
/** Насколько за строку прядь притягивается к голове выше подбородка и к спине ниже (доля). */
const HUG_PULL = 0.18
const BACK_PULL = 0.1
/** Как далеко вниз прядь «предчувствует» плечо и заранее отходит от тела (см и наклон). */
const DRAPE_LOOKAHEAD_CM = 7
const DRAPE_SLOPE = 0.55

/** «Фронтальность» направления: 1 — лицо (+Z), −1 — затылок. */
function frontness(azimuth: number): number {
  return Math.sin(azimuth)
}

/**
 * Высота линии роста волос по направлению: надо лбом, на висках, над ушами и на затылке
 * (кусочно-линейно по фронтальности).
 */
export function hairlineY(frame: HairFrame, style: HairStyle, azimuth: number): number {
  const s = frame.scale
  const front = frame.eyeY + style.frontLine * s
  const temple = frame.eyeY + Math.max(style.frontLine - 0.8, style.sideLine + 1.5) * s
  const side = frame.eyeY + style.sideLine * s
  const nape = frame.eyeY + style.napeLine * s
  const f = frontness(azimuth)
  const points: Array<[number, number]> = [
    [-1, nape],
    [-0.3, side],
    [0.2, side],
    [0.6, temple],
    [1, front],
  ]
  for (let index = 1; index < points.length; index += 1) {
    const [f1, y1] = points[index] as [number, number]
    const [f0, y0] = points[index - 1] as [number, number]
    if (f <= f1) return y0 + (y1 - y0) * smoothstep(f0, f1, f)
  }
  return front
}

/**
 * Толщина шапки: на макушке crown, к вискам и затылку side. У линии роста волосы сходят
 * на нет — кроме мест, где шапка переходит в ниспадающие пряди: там толщина сохраняется,
 * чтобы на стыке не было перетяжки.
 */
function capThickness(
  style: HairStyle,
  frame: HairFrame,
  polar: number,
  edge: number,
  azimuth: number,
): number {
  const s = frame.scale
  const base = style.crown + (style.side - style.crown) * smoothstep(0.2, 1.6, polar)
  const continues = style.kind === 'fall' && frontness(azimuth) < FALL_FRONTNESS
  const taper = continues ? 1 : 0.12 + 0.88 * (1 - smoothstep(0.78, 1, edge))
  return base * s * taper
}

/** Волна по длине пряди (см): у кудрей — мелкая частая, у волнистых — плавная. */
function wave(style: HairStyle, frame: HairFrame, column: number, along: number): number {
  if (style.waveHeight === 0) return 0
  const phase = hash(column * 0.37) * Math.PI * 2 + column * 0.45
  const main = Math.sin((2 * Math.PI * along) / (style.waveStep * frame.scale) + phase)
  // У кудрей добавляется вторая гармоника: завитки неровные, а не синусоида.
  const curl =
    style.waveStep < 3 ? 0.45 * Math.sin((4 * Math.PI * along) / style.waveStep + phase * 2) : 0
  return style.waveHeight * frame.scale * (main + curl)
}

/** Угол от макушки, на котором луч из центра черепа выходит на линию роста. */
function edgePolar(frame: HairFrame, style: HairStyle, azimuth: number): number {
  const target = hairlineY(frame, style, azimuth)
  let low = 0.05
  let high = Math.PI * 0.94
  for (let step = 0; step < 30; step += 1) {
    const middle = (low + high) / 2
    const radius =
      frame.headRadius(azimuth, middle) + capThickness(style, frame, middle, 1, azimuth)
    const y = frame.center[1] + Math.cos(middle) * radius
    if (y > target) low = middle
    else high = middle
  }
  return (low + high) / 2
}

/** Шапка волос: решётка по направлениям, каждая колонка от макушки до линии роста. */
function capGrid(frame: HairFrame, style: HairStyle): Grid {
  const points: Vec3[] = []
  const shades: number[] = []
  for (let column = 0; column < AZIMUTH_STEPS; column += 1) {
    const azimuth = (2 * Math.PI * column) / AZIMUTH_STEPS
    const end = edgePolar(frame, style, azimuth)
    const strand = 0.9 + 0.14 * hash(column)
    for (let row = 0; row <= CAP_ROWS; row += 1) {
      const edge = row / CAP_ROWS
      const polar = end * edge
      const along = polar * frame.headRadius(azimuth, polar)
      const thickness =
        capThickness(style, frame, polar, edge, azimuth) + wave(style, frame, column, along) * 0.5
      const radius = frame.headRadius(azimuth, polar) + Math.max(thickness, 0.12 * frame.scale)
      points.push(sphericalPoint(frame, azimuth, polar, radius))
      // У корней (у края и у макушки-пробора) волосы темнее, к середине светлее.
      shades.push(strand * (0.82 + 0.18 * smoothstep(0, 0.35, edge) * (1 - 0.3 * edge)))
    }
  }
  return { points, shades, columns: AZIMUTH_STEPS, rows: CAP_ROWS + 1, wrap: true }
}

/** Столбцы шапки, от которых спадают пряди: виски, бока и затылок — непрерывной дугой. */
function fallColumns(): number[] {
  const result: number[] = []
  const start = Math.ceil(((Math.PI - Math.asin(FALL_FRONTNESS)) / (2 * Math.PI)) * AZIMUTH_STEPS)
  const end = Math.floor(
    ((2 * Math.PI + Math.asin(FALL_FRONTNESS)) / (2 * Math.PI)) * AZIMUTH_STEPS,
  )
  for (let column = start; column <= end; column += 1) result.push(column % AZIMUTH_STEPS)
  return result
}

/**
 * Угол пряди ниже шеи: дуга мягко сжимается к спине до ±BACK_SPREAD (tanh сохраняет порядок
 * прядей), поэтому волосы лежат на спине по ширине лопаток, а не «накидкой» на плечах.
 */
function behindShoulders(frame: HairFrame, azimuth: number, y: number): number {
  const back = 1.5 * Math.PI
  const unwrapped = azimuth < Math.PI / 2 ? azimuth + 2 * Math.PI : azimuth
  // Пряди уходят за спину ещё на уровне шеи — выше плеча и выше воротника-стойки.
  const gather = smoothstep(
    frame.shoulderY + 27 * frame.scale,
    frame.shoulderY + 18 * frame.scale,
    y,
  )
  const offset = unwrapped - back
  const pressed = BACK_SPREAD * Math.tanh(offset / BACK_SPREAD)
  return back + offset + (pressed - offset) * gather
}

/**
 * Сколько места пряди нужно на уровне y: тело плюс зазор, причём плечо ниже учитывается
 * заранее — прядь плавно отходит от шеи, а не ломается на плече.
 */
function drapeRadius(frame: HairFrame, angle: number, y: number, end: number): number {
  let need = 0
  // Смотрим вниз не дальше кончиков: короткая прядь не отходит от плеча, до которого не достаёт.
  const reach = Math.min(DRAPE_LOOKAHEAD_CM, Math.max(y - end, 0))
  for (let below = 0; below <= reach; below += 1) {
    need = Math.max(need, frame.bodyRadius(angle, y - below) + BODY_GAP_CM - below * DRAPE_SLOPE)
  }
  return need
}

/**
 * Ниспадающие пряди: от края шапки вниз до длины причёски. Выше подбородка прядь мягко
 * повторяет форму головы, ниже ложится на спину и расходится книзу; за спину уходит ещё
 * на уровне шеи, поэтому не лежит на плечах.
 */
function fallGrid(frame: HairFrame, style: HairStyle, cap: Grid): Grid {
  const points: Vec3[] = []
  const shades: number[] = []
  const columns = fallColumns()
  const axis: [number, number] = [frame.center[0], frame.center[2]]
  const chinY = frame.eyeY - 9 * frame.scale
  columns.forEach((column) => {
    const azimuth = (2 * Math.PI * column) / AZIMUTH_STEPS
    const start = cap.points[column * cap.rows + cap.rows - 1] as Vec3
    const end =
      frame.eyeY - (style.length + style.ragged * (hash(column * 1.7) - 0.5) * 2) * frame.scale
    const step = (start[1] - end) / FALL_ROWS
    const thickness = style.side * frame.scale
    let radius = Math.hypot(start[0] - axis[0], start[2] - axis[1])
    const strand = cap.shades[column * cap.rows + cap.rows - 1] as number
    for (let row = 0; row <= FALL_ROWS; row += 1) {
      const y = start[1] - step * row
      const along = start[1] - y
      const angle = behindShoulders(frame, azimuth, y)
      const need = drapeRadius(frame, angle, y, end)
      if (row > 0) {
        const flare = (style.flare * frame.scale * step) / 10
        // Прядь притягивается к голове (выше подбородка) или к спине (ниже) с толщиной волос:
        // тяжёлые волосы лежат на теле, а не висят в воздухе.
        const hug = (y > chinY ? HUG_PULL : BACK_PULL) * (radius - (need + thickness))
        radius = Math.max(radius + flare - Math.max(hug, 0), need)
      }
      const r = radius + wave(style, frame, column, along) * smoothstep(0, 4 * frame.scale, along)
      points.push(
        row === 0 ? start : [axis[0] + r * Math.cos(angle), y, axis[1] + r * Math.sin(angle)],
      )
      // Кончики чуть светлее (выгорают), корни — как у шапки.
      shades.push(strand * (1 + 0.08 * (row / FALL_ROWS)))
    }
  })
  smoothAcross(points, columns.length, FALL_ROWS + 1)
  return { points, shades, columns: columns.length, rows: FALL_ROWS + 1, wrap: false }
}

/** Проходов сглаживания прядей поперёк полотна. */
const ACROSS_PASSES = 3

/**
 * Сглаживает положение прядей поперёк полотна (по соседним столбцам, кроме первой строки,
 * общей с шапкой): отдельная прядь, вытолкнутая краем воротника, не торчит «крылом», а
 * полотно волос ложится ровно.
 */
function smoothAcross(points: Vec3[], columns: number, rows: number): void {
  for (let pass = 0; pass < ACROSS_PASSES; pass += 1) {
    const before = points.map((point) => [...point] as Vec3)
    for (let column = 0; column < columns; column += 1) {
      const left = Math.max(column - 1, 0)
      const right = Math.min(column + 1, columns - 1)
      for (let row = 1; row < rows; row += 1) {
        const a = before[left * rows + row] as Vec3
        const b = before[column * rows + row] as Vec3
        const c = before[right * rows + row] as Vec3
        const point = points[column * rows + row] as Vec3
        point[0] = 0.25 * a[0] + 0.5 * b[0] + 0.25 * c[0]
        point[2] = 0.25 * a[2] + 0.5 * b[2] + 0.25 * c[2]
      }
    }
  }
  // У краёв полотна соседей с одной стороны нет: крайние пряди продолжают линию соседних.
  for (const [edge, inner, next] of [
    [0, 1, 2],
    [columns - 1, columns - 2, columns - 3],
  ] as const) {
    if (next < 0 || next >= columns) continue
    for (let row = 1; row < rows; row += 1) {
      const a = points[inner * rows + row] as Vec3
      const b = points[next * rows + row] as Vec3
      const point = points[edge * rows + row] as Vec3
      point[0] = 2 * a[0] - b[0]
      point[2] = 2 * a[2] - b[2]
    }
  }
}

/**
 * Волосы для причёски style на подогнанном теле: несколько сеток (шапка, пряди, хвост или
 * пучок). Лысая причёска — пустой список. obstacles — вершины надетых вещей: пряди и хвост
 * ложатся поверх одежды. Координаты — сантиметры, как у тела.
 */
export function hairMeshes(
  model: HumanModel,
  fitted: FittedHuman,
  style: HairStyle,
  obstacles: Float32Array[] = [],
): HairMeshData[] {
  if (style.kind === 'none') return []
  const frame = hairFrame(model, fitted, obstacles)
  const cap = capGrid(frame, style)
  const meshes = [gridMesh(cap)]
  if (style.kind === 'fall') meshes.push(gridMesh(fallGrid(frame, style, cap)))
  if (style.kind === 'ponytail') meshes.push(ponytailMesh(frame, style))
  if (style.kind === 'bun') meshes.push(bunMesh(frame))
  return meshes
}
