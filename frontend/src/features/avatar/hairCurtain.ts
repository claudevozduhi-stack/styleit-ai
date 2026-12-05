// Свободно висящие волосы (каре): пряди выходят из-под шапки волос немного выше самого
// широкого места головы и падают вниз по кругу — по бокам и сзади, лицо открыто. Это
// толстая «юбка» из внешней и внутренней поверхности с кромкой снизу и краями у лица.
// Пряди не заходят в голову, уши, шею и плечи: радиус не меньше тела плюс зазор, а
// выпуклости (уши) волосы плавно огибают, как настоящие. Чистые функции без three.js.
import { headAzimuth, type HeadFrame, type Vec3 } from './hairFrame'
import { gridPiece, mergePieces, type HairMeshData } from './hairGeometry'
import {
  angleGap,
  aroundHead,
  axisRadius,
  bodyRadius,
  meshRadius,
  type RadiusField,
} from './hairRadius'
import type { HumanModel } from './humanModel'

/** Форма каре (см при масштабе головы 1, углы в градусах от лица). */
export interface CurtainStyle {
  /** Азимут, с которого начинаются волосы у лица (по обе стороны). */
  frontDeg: number
  /** Нижний край у лица и сзади, ниже уровня глаз. */
  frontDropCm: number
  backDropCm: number
  /** Толщина пряди наверху и у кончиков. */
  topThicknessCm: number
  tipThicknessCm: number
  /** На какую высоту над самым широким местом шапки пряди лежат на ней. */
  wrapCm: number
  /** Насколько волосы расходятся книзу и подворачиваются внутрь у кончиков. */
  flareCm: number
  curlCm: number
}

/** Столбцы по кругу; ряды, лежащие на шапке, и висящие ряды. */
const COLUMNS = 56
const WRAP_ROWS = 6
const HANG_ROWS = 22
/** Зазор между волосами и телом (см при масштабе 1). */
const BODY_GAP_CM = 0.7
/** Насколько пряди лежат над шапкой (см при масштабе 1): без мерцания поверхностей. */
const ON_CAP_CM = 0.1
/** Проходы сглаживания внешней оболочки: волосы огибают уши плавно, без уступа. */
const ENVELOPE_STEPS = 8
/** Доля света внутренней стороны каре и кромок: они в тени волос. */
const INNER_SHADE = 0.25
const RIM_SHADE = 0.55
/** «Расстояние до края» для частей без неровного края (см): шейдер их не прореживает. */
const SOLID_EDGE_CM = 10
/** Проходы сглаживания верха столбцов по соседям. */
const TOP_SMOOTH_STEPS = 3

type Profile = { radius: number; y: number }

/** Ячейка решётки каре до построения точек. */
interface Cell {
  azimuth: number
  y: number
  radius: number
  thickness: number
  /** Подворот у кончиков (см): на столько радиус меньше висящей пряди. */
  curl: number
  /** Расстояние до кончиков вдоль пряди (см). */
  tip: number
}

/** Сглаженная ступенька 0..1. */
function smoothstep(from: number, to: number, value: number): number {
  const share = Math.min(Math.max((value - from) / (to - from), 0), 1)
  return share * share * (3 - 2 * share)
}

/** Азимуты столбцов: от лица с одной стороны через затылок к лицу с другой. */
function columnAzimuths(style: CurtainStyle): number[] {
  const start = (style.frontDeg * Math.PI) / 180
  const span = 2 * Math.PI - 2 * start
  return Array.from({ length: COLUMNS }, (_, column) => start + (span * column) / (COLUMNS - 1))
}

/** Самая широкая точка шапки у азимута (выше глаз). */
function widestCapPoint(frame: HeadFrame, cap: HairMeshData, azimuth: number): Profile {
  const half = Math.PI / (COLUMNS - 1)
  let best: Profile = { radius: 0, y: frame.eyeY + 2 * frame.scale }
  for (let vertex = 0; vertex < cap.positions.length / 3; vertex += 1) {
    const x = cap.positions[vertex * 3] as number
    const y = cap.positions[vertex * 3 + 1] as number
    const z = cap.positions[vertex * 3 + 2] as number
    if (y < frame.eyeY || angleGap(headAzimuth(frame, x, z), azimuth) > half) continue
    const radius = axisRadius(frame, x, z)
    if (radius > best.radius) best = { radius, y }
  }
  return best
}

/** Верх каждого столбца: самая широкая точка шапки, сглаженная по соседним столбцам. */
function columnTops(frame: HeadFrame, cap: HairMeshData, azimuths: number[]): Profile[] {
  let tops = azimuths.map((azimuth) => widestCapPoint(frame, cap, azimuth))
  for (let step = 0; step < TOP_SMOOTH_STEPS; step += 1) {
    tops = tops.map((profile, column) => {
      const before = tops[Math.max(column - 1, 0)] as Profile
      const after = tops[Math.min(column + 1, tops.length - 1)] as Profile
      return {
        radius: (before.radius + 2 * profile.radius + after.radius) / 4,
        y: (before.y + 2 * profile.y + after.y) / 4,
      }
    })
  }
  return tops
}

/** Поля радиусов вокруг головы: тело (нельзя заходить) и шапка (лечь на неё). */
interface Fields {
  body: RadiusField
  cap: RadiusField
}

/**
 * Ячейка: верхние ряды лежат на шапке, нижние висят до кончиков, расходясь и подворачиваясь
 * внутрь. Радиус здесь — наименьший допустимый, без сглаживания.
 */
function curtainCell(
  frame: HeadFrame,
  style: CurtainStyle,
  fields: Fields,
  azimuth: number,
  top: Profile,
  row: number,
): Cell {
  const scale = frame.scale
  // 1 у лица, 0 на затылке: каре чуть длиннее спереди.
  const front = 1 - smoothstep((style.frontDeg * Math.PI) / 180, Math.PI, angleGap(azimuth, 0))
  const dropCm = style.backDropCm + (style.frontDropCm - style.backDropCm) * front
  const bottom = frame.eyeY - dropCm * scale
  const hanging = Math.max(row - WRAP_ROWS, 0) / (HANG_ROWS - 1)
  const wrapped = Math.max(WRAP_ROWS - row, 0) / WRAP_ROWS
  const y = top.y + style.wrapCm * scale * wrapped + (bottom - top.y) * hanging
  const curl = style.curlCm * scale * smoothstep(0.75, 1, hanging)
  const shaped =
    wrapped > 0
      ? fields.cap(azimuth, y) + ON_CAP_CM * scale
      : top.radius + style.flareCm * scale * Math.sin((hanging * Math.PI) / 2) - curl
  const thickness =
    (style.topThicknessCm + (style.tipThicknessCm - style.topThicknessCm) * hanging) * scale
  return {
    azimuth,
    y,
    radius: Math.max(shaped, fields.body(azimuth, y) + BODY_GAP_CM * scale),
    // Наверху внутренняя поверхность прячется под шапку.
    thickness: thickness * (1 - wrapped),
    curl,
    tip: y - bottom,
  }
}

/**
 * Наименьшие радиусы: висящие ряды не сужаются ниже самого широкого места выше по столбцу
 * (волосы падают с уха и затылка прямо вниз), кроме подворота у кончиков.
 */
function fallingRadii(grid: Cell[][]): number[][] {
  const required = grid.map((row) => row.map((cell) => cell.radius))
  for (let row = WRAP_ROWS + 1; row < grid.length; row += 1) {
    const current = required[row] as number[]
    const above = required[row - 1] as number[]
    current.forEach((radius, column) => {
      const cell = (grid[row] as Cell[])[column] as Cell
      const upper = (grid[row - 1] as Cell[])[column] as Cell
      current[column] = Math.max(radius, (above[column] as number) + upper.curl - cell.curl)
    })
  }
  return required
}

/**
 * Оболочка висящих волос сглаживается по соседям, оставаясь не ближе к телу, чем нужно:
 * над ушами и плечами волосы выгибаются плавно, без уступа.
 */
function smoothEnvelope(grid: Cell[][]): Cell[][] {
  const required = fallingRadii(grid)
  let radii = required.map((row) => row.slice())
  for (let step = 0; step < ENVELOPE_STEPS; step += 1) {
    const previous = radii
    radii = previous.map((row, rowIndex) =>
      row.map((radius, column) => {
        if (rowIndex < WRAP_ROWS) return radius
        const at = (r: number, c: number) =>
          (previous[Math.min(r, previous.length - 1)] as number[])[
            Math.min(Math.max(c, 0), row.length - 1)
          ] as number
        const around = at(rowIndex - 1, column) + at(rowIndex + 1, column)
        const blurred =
          (around + at(rowIndex, column - 1) + at(rowIndex, column + 1) + 4 * radius) / 8
        return Math.max(blurred, (required[rowIndex] as number[])[column] as number)
      }),
    )
  }
  return grid.map((row, rowIndex) =>
    row.map((cell, column) => ({
      ...cell,
      radius: (radii[rowIndex] as number[])[column] as number,
    })),
  )
}

/**
 * Висящие волосы каре: внешняя и внутренняя поверхность, кромка снизу и края у лица.
 * cap — шапка волос (по ней верх столбцов), positions — вершины тела после fitHuman.
 */
export function hairCurtain(
  model: HumanModel,
  positions: Float32Array,
  frame: HeadFrame,
  cap: HairMeshData,
  style: CurtainStyle,
): HairMeshData {
  const azimuths = columnAzimuths(style)
  const tops = columnTops(frame, cap, azimuths)
  const fields: Fields = { body: bodyRadius(frame, model, positions), cap: meshRadius(frame, cap) }
  const grid = Array.from({ length: WRAP_ROWS + HANG_ROWS }, (_, row) =>
    azimuths.map((azimuth, column) =>
      curtainCell(frame, style, fields, azimuth, tops[column] as Profile, row),
    ),
  )
  return curtainPieces(frame, smoothEnvelope(grid), azimuths)
}

/** Части каре: две поверхности, кромка снизу и два края у лица. */
function curtainPieces(frame: HeadFrame, grid: Cell[][], azimuths: number[]): HairMeshData {
  const outer = grid.map((row) =>
    row.map((cell) => aroundHead(frame, cell.azimuth, cell.radius, cell.y)),
  )
  // Внутренняя поверхность у кончиков чуть выше внешней: прядь подвёрнута.
  const inner = grid.map((row) =>
    row.map((cell) =>
      aroundHead(frame, cell.azimuth, cell.radius - cell.thickness, cell.y + cell.curl * 0.6),
    ),
  )
  const fromAxis = (point: Vec3): Vec3 => [
    point[0] - frame.center[0],
    0,
    point[2] - frame.center[2],
  ]
  const toAxis = (point: Vec3): Vec3 => [frame.center[0] - point[0], 0, frame.center[2] - point[2]]
  const down = (): Vec3 => [0, -1, 0]
  const tip = (row: number, column: number) => grid[row]?.[column]?.tip ?? 0
  const last = grid.length - 1
  const lastColumn = azimuths.length - 1
  // Края у лица смотрят к лицу: по касательной к кругу в сторону меньшего угла от лица.
  const towardFace = (azimuth: number, side: 1 | -1) => (): Vec3 => [
    -Math.cos(azimuth) * side,
    0,
    Math.sin(azimuth) * side,
  ]
  const edgeStrip = (column: number) =>
    outer.map((row, rowIndex) => [row[column] as Vec3, (inner[rowIndex] as Vec3[])[column] as Vec3])
  return mergePieces([
    gridPiece(outer, tip, down, fromAxis),
    gridPiece(inner, tip, down, toAxis, INNER_SHADE),
    // Кромка снизу сплошная и тёмная: в просветах между кончиками видна она, а не фон.
    gridPiece(
      [outer[last] as Vec3[], inner[last] as Vec3[]],
      () => SOLID_EDGE_CM,
      down,
      () => [0, -1, 0],
      INNER_SHADE,
    ),
    gridPiece(
      edgeStrip(0),
      (row) => tip(row, 0),
      down,
      towardFace(azimuths[0] as number, 1),
      RIM_SHADE,
    ),
    gridPiece(
      edgeStrip(lastColumn),
      (row) => tip(row, lastColumn),
      down,
      towardFace(azimuths[lastColumn] as number, -1),
      RIM_SHADE,
    ),
  ])
}
