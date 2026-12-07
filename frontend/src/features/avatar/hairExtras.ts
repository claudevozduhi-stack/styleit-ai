// Хвост и пучок: собранные волосы поверх гладкой шапки. Строятся кодом как решётки
// (столбцы — по окружности, строки — вдоль волос), чтобы блик шёл вдоль прядей.
// Чистые функции без three.js.
import { sphericalPoint, type HairFrame, type Vec3 } from './hairFrame'
import { gridMesh, hash, smoothstep, type Grid, type HairMeshData } from './hairGrid'
import type { HairStyle } from './hairStyles'

/** Направление «назад» (затылок) по кругу: от +X против часовой стрелки к +Z. */
const BACK = 1.5 * Math.PI
/** Хвост: строк вдоль, точек по окружности, где резинка (доля длины). */
const TAIL_ROWS = 40
const TAIL_SEGMENTS = 20
const BAND_SHARE = 0.05
/** Отступ хвоста от спины (см) и как далеко вниз он «видит» спину или воротник (см, наклон). */
const TAIL_GAP_CM = 0.8
const TAIL_LOOKAHEAD_CM = 10
const TAIL_SLOPE = 0.45

type Vec = Vec3

const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const scaled = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k]
const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
const unit = (a: Vec): Vec => scaled(a, 1 / (Math.hypot(...a) || 1))

/** Толщина хвоста вдоль длины (см эталонной головы): резинка, пышное начало, тонкий кончик. */
function tailRadius(t: number): number {
  const band = 1 - smoothstep(0, BAND_SHARE * 2, t)
  return 0.35 + 3.1 * (1 - t) ** 0.75 * (1 - band) + 1.3 * band
}

/** Средняя линия хвоста: от затылка назад и вниз, мимо спины с зазором. */
function tailCenter(frame: HairFrame, style: HairStyle, t: number, base: Vec3): Vec3 {
  const s = frame.scale
  const out = (1.2 + 2.4 * smoothstep(0, 0.25, t)) * s
  const y = base[1] - style.length * s * t ** 1.05
  // Отступ от оси головы назад: не меньше, чем спина (или воротник) на этом уровне и чуть
  // ниже плюс зазор и толщина — хвост заранее отходит и ложится поверх одежды.
  let reachOut = 0
  for (let below = 0; below <= TAIL_LOOKAHEAD_CM; below += 1) {
    reachOut = Math.max(reachOut, frame.bodyRadius(BACK, y - below) - below * TAIL_SLOPE)
  }
  const body = reachOut + TAIL_GAP_CM + tailRadius(t) * s
  const distance = Math.max(frame.center[2] - base[2] + out, body)
  return [base[0] + 0.6 * s * Math.sin(t * Math.PI * 1.3), y, frame.center[2] - distance]
}

/** Кольцо точек вокруг средней линии в плоскости, перпендикулярной направлению хвоста. */
function ringAround(center: Vec3, direction: Vec3, radius: number, column: number): Vec3 {
  const side = unit(cross(direction, [1, 0, 0]))
  const other = unit(cross(direction, side))
  const angle = (2 * Math.PI * column) / TAIL_SEGMENTS
  return add(
    center,
    add(scaled(side, Math.cos(angle) * radius), scaled(other, Math.sin(angle) * radius)),
  )
}

/** Хвост: трубка волос от затылка вниз, с тёмной резинкой у основания. */
export function ponytailMesh(frame: HairFrame, style: HairStyle): HairMeshData {
  const polar = (70 * Math.PI) / 180
  const base = sphericalPoint(frame, BACK, polar, frame.headRadius(BACK, polar) + 0.9 * frame.scale)
  const centers = Array.from({ length: TAIL_ROWS + 1 }, (_, row) =>
    tailCenter(frame, style, row / TAIL_ROWS, base),
  )
  const points: Vec3[] = []
  const shades: number[] = []
  for (let column = 0; column < TAIL_SEGMENTS; column += 1) {
    const strand = 0.9 + 0.14 * hash(column + 500)
    centers.forEach((center, row) => {
      const t = row / TAIL_ROWS
      const next = centers[Math.min(row + 1, TAIL_ROWS)] as Vec3
      const previous = centers[Math.max(row - 1, 0)] as Vec3
      const direction = unit([next[0] - previous[0], next[1] - previous[1], next[2] - previous[2]])
      // Пряди хвоста чуть закручены и неровны: радиус немного «дышит» по окружности.
      const radius = tailRadius(t) * frame.scale * (1 + 0.08 * Math.sin(column * 2.1 + t * 9))
      points.push(ringAround(center, direction, radius, column + t * 2))
      shades.push(t < BAND_SHARE ? 0.35 : strand * (0.92 + 0.12 * t))
    })
  }
  return gridMesh({
    points,
    shades,
    columns: TAIL_SEGMENTS,
    rows: TAIL_ROWS + 1,
    wrap: true,
  } satisfies Grid)
}

/** Пучок: сплюснутый шар волос на затылке со спиральными валиками прядей. */
export function bunMesh(frame: HairFrame): HairMeshData {
  const s = frame.scale
  const polar = (50 * Math.PI) / 180
  const center = sphericalPoint(frame, BACK, polar, frame.headRadius(BACK, polar) + 2.3 * s)
  const columns = 28
  const rows = 18
  const points: Vec3[] = []
  const shades: number[] = []
  for (let column = 0; column < columns; column += 1) {
    const azimuth = (2 * Math.PI * column) / columns
    for (let row = 0; row <= rows; row += 1) {
      const elevation = (Math.PI * row) / rows
      const radius = 3.6 * s * (1 + 0.07 * Math.sin(6 * azimuth + 4 * elevation))
      const ring = Math.sin(elevation) * radius
      points.push([
        center[0] + ring * Math.cos(azimuth),
        center[1] + Math.cos(elevation) * radius * 0.8,
        center[2] + ring * Math.sin(azimuth) * 0.85,
      ])
      shades.push(0.88 + 0.12 * hash(column * 3 + row))
    }
  }
  return gridMesh({ points, shades, columns, rows: rows + 1, wrap: true })
}
