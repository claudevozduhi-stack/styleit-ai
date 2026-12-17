// Головные уборы поверх головы и причёски: шапка-бини (свободная макушка и отворот),
// бейсболка (плотная тулья и козырёк) и берет (плоский объём, сдвинутый набок).
// Поверхность строится по лучам из центра черепа: радиус — наибольший из головы и волос
// плюс толщина ткани, поэтому волосы не проступают сквозь убор. Чистые функции без three.js.
import type { MeshData, Rgb } from '../../avatar/loft'
import type { BodyModel } from '../../avatar/sections'
import { gridMesh, type PointGrid, type Vec3 } from './meshGrid'
import type { HatKind } from './kinds'

/** Опора убора: центр черепа, уровень глаз, масштаб головы и её форма по лучам. */
export interface HatFrame {
  center: Vec3
  eyeY: number
  scale: number
  /** Расстояние от центра черепа до кожи по направлению (азимут с +X к +Z, угол от вертикали). */
  headRadius: (azimuth: number, polar: number) => number
}

/** Разрешение карты волос и сетки убора. */
const AZIMUTH_STEPS = 96
const POLAR_STEPS = 48
const HAT_COLUMNS = 72
const HAT_ROWS = 26

/** Нижний край убора над уровнем глаз (в см эталонной головы): спереди, сбоку, сзади. */
const EDGE_LINES: Record<HatKind, { front: number; side: number; back: number }> = {
  beanie: { front: 3.6, side: 0.8, back: -3 },
  cap: { front: 4.4, side: 2.6, back: 0.6 },
  beret: { front: 4.8, side: 3.6, back: 2.4 },
}

/** Номер ячейки по кругу с переходом через край. */
function wrap(index: number, size: number): number {
  return ((index % size) + size) % size
}

/**
 * Сферическая карта волос: наибольшее расстояние вершин причёски от центра черепа по
 * ячейкам направлений; соседние ячейки расширяются, чтобы между ними не было просветов.
 */
export function hairRadiusMap(center: Vec3, hair: readonly Float32Array[]): Float32Array {
  const map = new Float32Array(AZIMUTH_STEPS * POLAR_STEPS)
  for (const positions of hair) {
    for (let index = 0; index < positions.length; index += 3) {
      const dx = (positions[index] as number) - center[0]
      const dy = (positions[index + 1] as number) - center[1]
      const dz = (positions[index + 2] as number) - center[2]
      const radius = Math.hypot(dx, dy, dz)
      if (radius < 1e-6) continue
      const polar = Math.acos(Math.min(Math.max(dy / radius, -1), 1))
      const column = wrap(
        Math.round((Math.atan2(dz, dx) / (2 * Math.PI)) * AZIMUTH_STEPS),
        AZIMUTH_STEPS,
      )
      const row = Math.min(Math.round((polar / Math.PI) * (POLAR_STEPS - 1)), POLAR_STEPS - 1)
      const cell = row * AZIMUTH_STEPS + column
      map[cell] = Math.max(map[cell] as number, radius)
    }
  }
  const grown = map.slice()
  for (let row = 0; row < POLAR_STEPS; row += 1) {
    for (let column = 0; column < AZIMUTH_STEPS; column += 1) {
      let best = 0
      for (let dr = -1; dr <= 1; dr += 1) {
        for (let dc = -1; dc <= 1; dc += 1) {
          const r = row + dr
          if (r < 0 || r >= POLAR_STEPS) continue
          best = Math.max(best, map[r * AZIMUTH_STEPS + wrap(column + dc, AZIMUTH_STEPS)] as number)
        }
      }
      grown[row * AZIMUTH_STEPS + column] = best
    }
  }
  return grown
}

/** Радиус карты волос по направлению (0 — волос там нет). */
function sampleHair(map: Float32Array, azimuth: number, polar: number): number {
  const column = wrap(Math.round((azimuth / (2 * Math.PI)) * AZIMUTH_STEPS), AZIMUTH_STEPS)
  const row = Math.min(
    Math.max(Math.round((polar / Math.PI) * (POLAR_STEPS - 1)), 0),
    POLAR_STEPS - 1,
  )
  return map[row * AZIMUTH_STEPS + column] as number
}

/** «Фронтальность» направления: 1 — лицо (+Z), −1 — затылок. */
function frontness(azimuth: number): number {
  return Math.sin(azimuth)
}

/** Высота нижнего края убора по направлению: плавно от лба через виски к затылку. */
export function hatEdgeY(frame: HatFrame, kind: HatKind, azimuth: number): number {
  const lines = EDGE_LINES[kind]
  const f = frontness(azimuth)
  const line =
    f >= 0
      ? lines.side + (lines.front - lines.side) * f ** 1.5
      : lines.side + (lines.back - lines.side) * (-f) ** 1.2
  return frame.eyeY + line * frame.scale
}

/** Угол от вертикали, на котором луч из центра черепа выходит на высоту y у кожи головы. */
export function polarAtHeight(frame: HatFrame, azimuth: number, y: number): number {
  let low = 0.05
  let high = Math.PI - 0.05
  for (let step = 0; step < 30; step += 1) {
    const middle = (low + high) / 2
    const height = frame.center[1] + Math.cos(middle) * frame.headRadius(azimuth, middle)
    if (height > y) low = middle
    else high = middle
  }
  return (low + high) / 2
}

/** Насколько убор отходит от головы и волос по направлению, см. */
function hatLift(kind: HatKind, share: number, scale: number): number {
  if (kind === 'cap') return 0.35 * scale
  if (kind === 'beanie') {
    // Свободная макушка и отворот у края.
    const slouch = 1.3 * (1 - share) ** 2
    const cuff = share > 0.82 ? 0.45 : 0
    return (0.55 + slouch + cuff) * scale
  }
  // Берет облегает голову, а его объём — плоский диск по бокам (см. beretSpread).
  return 0.45 * scale
}

/**
 * Берет: поля диска расходятся в стороны (а не вверх), сильнее к +X, и чуть приподняты с
 * той же стороны — берет сдвинут набок. Возвращает сдвиг по горизонтали и по высоте, см.
 */
function beretSpread(azimuth: number, share: number, scale: number): [number, number] {
  const disc = Math.sin(Math.PI * Math.min(share * 1.15, 1)) ** 1.3
  const side = 1 + 0.35 * Math.cos(azimuth)
  return [4.2 * scale * disc * side, 1.1 * scale * disc * Math.cos(azimuth)]
}

/** Тулья (купол) убора: строки от макушки к краю, столбцы по кругу. */
function crownGrid(frame: HatFrame, hair: Float32Array, kind: HatKind): PointGrid {
  const columns = Array.from({ length: HAT_COLUMNS }, (_, k) => (2 * Math.PI * k) / HAT_COLUMNS)
  const edges = columns.map((azimuth) =>
    polarAtHeight(frame, azimuth, hatEdgeY(frame, kind, azimuth)),
  )
  const grid: PointGrid = []
  for (let row = 0; row <= HAT_ROWS; row += 1) {
    const share = row / HAT_ROWS
    grid.push(
      columns.map((azimuth, column) => {
        const polar = share * (edges[column] as number)
        const base = Math.max(frame.headRadius(azimuth, polar), sampleHair(hair, azimuth, polar))
        const radius = base + hatLift(kind, share, frame.scale)
        const [spread, rise] = kind === 'beret' ? beretSpread(azimuth, share, frame.scale) : [0, 0]
        const ring = Math.sin(polar) * radius + spread
        return [
          frame.center[0] + ring * Math.cos(azimuth),
          frame.center[1] + Math.cos(polar) * radius + rise,
          frame.center[2] + ring * Math.sin(azimuth),
        ] as Vec3
      }),
    )
  }
  return grid
}

/** Козырёк бейсболки: от края тульи вперёд, к краям короче, чуть изогнут вниз. */
function visorGrid(crown: PointGrid, scale: number): PointGrid {
  const edge = crown[crown.length - 1] as Vec3[]
  const span = 0.8
  const columns = edge
    .map((point, index) => ({ point, azimuth: (2 * Math.PI * index) / edge.length }))
    .filter(({ azimuth }) => Math.abs(azimuth - Math.PI / 2) <= span)
  const rows = 7
  return Array.from({ length: rows + 1 }, (_, row) => {
    const d = row / rows
    return columns.map(({ point, azimuth }) => {
      const across = (azimuth - Math.PI / 2) / span
      const length = 7.2 * scale * Math.cos((across * Math.PI) / 2) ** 0.6 + 0.4
      const forward: Vec3 = [0.55 * Math.cos(azimuth), 0, 0.45 + 0.55 * Math.sin(azimuth)]
      const norm = Math.hypot(...forward)
      const reach = d * length
      return [
        point[0] + (forward[0] / norm) * reach,
        point[1] - 0.6 * scale - (0.12 + 0.25 * across * across) * reach * d,
        point[2] + (forward[2] / norm) * reach,
      ] as Vec3
    })
  })
}

/** Головной убор целиком. hair — вершины причёски (пусто, если волос нет). */
export function hatMeshes(
  frame: HatFrame,
  hair: readonly Float32Array[],
  kind: HatKind,
  color: Rgb,
): MeshData[] {
  const crown = crownGrid(frame, hairRadiusMap(frame.center, hair), kind)
  // Строки идут от макушки вниз, столбцы — по кругу: наружу смотрит обратная сторона.
  const meshes = [gridMesh(crown, color, { closed: true, flip: true })]
  if (kind === 'cap') meshes.push(gridMesh(visorGrid(crown, frame.scale), color, { closed: false }))
  return meshes
}

/** Высота головы эталонной фигуры, см: масштаб процедурной головы считается от неё. */
const REFERENCE_HEAD_HEIGHT_CM = 22

/**
 * Опора убора для процедурной фигуры (пока скан тела грузится, и для миниатюр): голова —
 * эллипсоид по её сечениям, глаза — на 45 % высоты головы.
 */
export function procedureHatFrame(body: BodyModel): HatFrame {
  const sections = body.parts.head.sections
  const first = sections[0]
  const last = sections[sections.length - 1]
  if (!first || !last) throw new RangeError('У фигуры нет сечений головы')
  const bottom = first.y
  const top = last.y + 0.7 * (last.girth / (2 * Math.PI))
  const widest = sections.reduce(
    (best, section) => (section.girth > best.girth ? section : best),
    first,
  )
  const radius = widest.girth / (2 * Math.PI)
  const halfWidth = radius / Math.sqrt((1 + widest.depthRatio ** 2) / 2)
  const halfDepth = halfWidth * widest.depthRatio
  const height = top - bottom
  const eyeY = bottom + 0.45 * height
  const center: Vec3 = [widest.centerX, eyeY + 0.11 * height, widest.centerZ ?? 0]
  const halfHeight = top - center[1]
  return {
    center,
    eyeY,
    scale: height / REFERENCE_HEAD_HEIGHT_CM,
    headRadius: (azimuth, polar) => {
      const x = Math.sin(polar) * Math.cos(azimuth)
      const z = Math.sin(polar) * Math.sin(azimuth)
      const y = Math.cos(polar)
      return 1 / Math.sqrt((x / halfWidth) ** 2 + (z / halfDepth) ** 2 + (y / halfHeight) ** 2)
    },
  }
}
