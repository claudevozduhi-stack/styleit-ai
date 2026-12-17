// Ремень: лента по поясу брюк, юбки или по талии платья поверх одежды, спереди пряжка.
// Чистые функции без three.js; координаты в сантиметрах.
import type { MeshData, Rgb } from '../../avatar/loft'
import { combine, gridMesh, roundedBoxMesh, unit, type PointGrid, type Vec3 } from './meshGrid'
import type { BeltKind } from './kinds'
import type { TorsoProfile } from './torsoProfile'

/** Ширина ремня по виду, см. */
export const BELT_WIDTH_CM: Record<BeltKind, number> = { regular: 3.5, thin: 1.8, chain: 1.2 }
/** Зазор между ремнём и одеждой и толщина ремня, см. */
const BELT_GAP_CM = 0.15
const BELT_THICKNESS_CM = 0.35
/** Пояс ремня ниже верхнего края брюк или юбки, см: ремень проходит в шлёвки. */
const BELOW_WAISTBAND_CM = 2.2
/** Точек по кругу. */
const BELT_POINTS = 96

export interface BeltMeshes {
  strap: MeshData
  buckle: MeshData
}

/** Высота середины ремня: под верхним краем низа образа или на талии. */
export function beltCenterY(waistbandTopY: number | null, waistY: number, kind: BeltKind): number {
  if (waistbandTopY === null) return waistY
  return waistbandTopY - Math.max(BELOW_WAISTBAND_CM, BELT_WIDTH_CM[kind] / 2 + 0.6)
}

/**
 * Ремень: замкнутая лента с толщиной (наружная и внутренняя стороны, верх и низ) по
 * контуру одежды на высоте centerY и пряжка спереди.
 */
export function beltMeshes(
  profile: TorsoProfile,
  centerY: number,
  kind: BeltKind,
  color: Rgb,
  hardware: Rgb,
): BeltMeshes {
  const half = BELT_WIDTH_CM[kind] / 2
  // Ремень не повторяет мелкие складки ткани: радиус — наибольший по ширине ленты.
  const radiusAt = (angle: number) =>
    Math.max(profile.radiusAt(centerY - half, angle), profile.radiusAt(centerY + half, angle))
  const [centerX, centerZ] = profile.centerAt(centerY)
  const point = (angle: number, y: number, offset: number): Vec3 => {
    const radius = radiusAt(angle) + BELT_GAP_CM + offset
    return [centerX + radius * Math.cos(angle), y, centerZ + radius * Math.sin(angle)]
  }
  // Сечение ленты — прямоугольник: низ снаружи, верх снаружи, верх внутри, низ внутри.
  const corners: Array<[number, number]> = [
    [-half, BELT_THICKNESS_CM],
    [half, BELT_THICKNESS_CM],
    [half, 0],
    [-half, 0],
  ]
  const grid: PointGrid = corners.map(([dy, offset]) =>
    Array.from({ length: BELT_POINTS }, (_, k) =>
      point((2 * Math.PI * k) / BELT_POINTS, centerY + dy, offset),
    ),
  )
  grid.push(grid[0] as Vec3[])
  const strap = gridMesh(grid, color, { closed: true })
  const front = Math.PI / 2
  const surface = point(front, centerY, BELT_THICKNESS_CM)
  const out = unit([Math.cos(front), 0, Math.sin(front)])
  const buckleHalf =
    kind === 'regular' ? { width: 2.4, height: half + 0.5 } : { width: 1.2, height: half + 0.3 }
  const buckle = roundedBoxMesh(
    { center: combine([1, surface], [0.3, out]), right: [1, 0, 0], up: [0, 1, 0], out },
    { ...buckleHalf, depth: 0.3 },
    hardware,
    8,
  )
  return { strap, buckle }
}
