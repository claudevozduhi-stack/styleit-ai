// Шейный платок: мягкий валик вокруг основания шеи поверх воротника, узел спереди и два
// конца, которые лежат на груди. Чистые функции без three.js; координаты в сантиметрах.
import type { MeshData, Rgb } from '../../avatar/loft'
import type { Landmarks } from '../../avatar/sections'
import { gridMesh, roundedBoxMesh, unit, type PointGrid, type Vec3 } from './meshGrid'
import type { TorsoProfile } from './torsoProfile'

/** Точек по кругу валика и по его сечению. */
const WRAP_POINTS = 72
const WRAP_SECTION = 10
/** Толщина валика (сложенный платок) и зазор над одеждой, см. */
const WRAP_THICKNESS_CM = 1.3
const WRAP_GAP_CM = 0.25
/** Узел спереди чуть сбоку (рад от середины груди) и концы платка. */
const KNOT_SHIFT = 0.22
const TAIL_LENGTH_CM = 12
const TAIL_ROWS = 12
const TAIL_COLUMNS = 5
const TAIL_GAP_CM = 0.5

/** Высоты низа и верха валика: чуть выше основания шеи, до середины шеи. */
export function scarfBand(landmarks: Landmarks): { low: number; high: number } {
  const neck = landmarks.neckTopY - landmarks.neckBaseY
  return { low: landmarks.neckBaseY + 0.05 * neck, high: landmarks.neckBaseY + 0.55 * neck }
}

/**
 * Валик: сечение — овал толщиной WRAP_THICKNESS_CM, внутренняя сторона лежит на шее или
 * воротнике. Радиус по кругу — наибольший на середине и верху валика: ниже шея переходит в
 * плечи, и по низу валик разошёлся бы до плеч.
 */
function wrapMesh(profile: TorsoProfile, low: number, high: number, color: Rgb): MeshData {
  const middle = (low + high) / 2
  const halfHeight = (high - low) / 2
  const [centerX, centerZ] = profile.centerAt(middle)
  const inner = (angle: number) =>
    Math.max(profile.radiusAt(middle, angle), profile.radiusAt(high, angle)) + WRAP_GAP_CM
  const grid: PointGrid = []
  for (let step = 0; step <= WRAP_SECTION; step += 1) {
    // Сечение по кругу против часовой стрелки: снизу изнутри наружу и вверх.
    const phase = -Math.PI / 2 + (2 * Math.PI * step) / WRAP_SECTION
    const across = (Math.cos(phase) + 1) / 2
    const up = Math.sin(phase)
    grid.push(
      Array.from({ length: WRAP_POINTS }, (_, k) => {
        const angle = (2 * Math.PI * k) / WRAP_POINTS
        const radius = inner(angle) + across * WRAP_THICKNESS_CM
        return [
          centerX + radius * Math.cos(angle),
          middle + up * halfHeight,
          centerZ + radius * Math.sin(angle),
        ] as Vec3
      }),
    )
  }
  return gridMesh(grid, color, { closed: true })
}

/** Конец платка: полоска от узла вниз по груди, к низу шире и чуть отходит в сторону. */
function tailMesh(profile: TorsoProfile, topY: number, angle: number, side: 1 | -1, color: Rgb) {
  const grid: PointGrid = []
  for (let row = 0; row <= TAIL_ROWS; row += 1) {
    const t = row / TAIL_ROWS
    const y = topY - t * TAIL_LENGTH_CM
    const width = 2.6 + 2.4 * t
    const radius = profile.radiusAt(y, angle) || 10
    // Концы расходятся от узла в стороны, как у завязанного платка.
    const spread = side * (0.12 + 0.22 * t)
    grid.push(
      Array.from({ length: TAIL_COLUMNS }, (_, column) => {
        const offset = (column / (TAIL_COLUMNS - 1) - 0.5) * width
        const around = angle + spread + offset / radius
        return profile.pointAt(y, around, TAIL_GAP_CM + 0.4 * t)
      }),
    )
  }
  return gridMesh(grid, color, { closed: false })
}

/** Платок целиком: валик, узел и два конца. */
export function scarfMeshes(profile: TorsoProfile, landmarks: Landmarks, color: Rgb): MeshData[] {
  const { low, high } = scarfBand(landmarks)
  const knotAngle = Math.PI / 2 - KNOT_SHIFT
  const knotY = low + 0.5
  const surface = profile.pointAt(knotY, knotAngle, WRAP_GAP_CM + WRAP_THICKNESS_CM)
  const out = unit([Math.cos(knotAngle), 0, Math.sin(knotAngle)])
  // Правая тройка осей: right × up = out.
  const right: Vec3 = [Math.sin(knotAngle), 0, -Math.cos(knotAngle)]
  const center: Vec3 = [surface[0] + out[0] * 0.8, surface[1], surface[2] + out[2] * 0.8]
  const knot = roundedBoxMesh(
    { center, right, up: [0, 1, 0], out },
    { width: 1.9, height: 1.7, depth: 1.2 },
    color,
    3,
  )
  const tailTop = knotY - 1.2
  return [
    wrapMesh(profile, low, high, color),
    knot,
    tailMesh(profile, tailTop, knotAngle + 0.05, 1, color),
    tailMesh(profile, tailTop, knotAngle - 0.05, -1, color),
  ]
}
