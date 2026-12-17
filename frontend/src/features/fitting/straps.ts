// Бретели и лямки платья: лента от верхнего края переда через плечо к краю спинки. Форма
// ленты снимается с самого тела (вершины туловища скана и уже надетых вещей) лучами в
// вертикальной плоскости, поэтому бретель ложится на плечо, а не проходит сквозь него.
// Сарафан и платье «на бретелях» — тонкие бретели, остальные платья и майки — широкие лямки.
// Чистые функции без three.js.
import { loftMesh, toRing, type MeshData, type Rgb } from '../avatar/loft'
import { PART } from '../avatar/humanModel'
import type { BodyModel, BodySurface } from '../avatar/sections'
import type { ClothingCategory as Category } from '../../types/catalog'
import { gridMesh } from './collarGrid'
import type { GarmentPart } from './garment'
import { sleeveLengthFor } from './sleeves'
import type { Vec3 } from './surfacePath'

/** Ширина бретели и её место на плече. */
export interface StrapSpec {
  /** Ширина ленты, см. */
  widthCm: number
  /** Середина бретели от середины тела в долях полуширины плеч. */
  shoulderShare: number
}

/** Тонкая бретель сарафана. */
const THIN_STRAP: StrapSpec = { widthCm: 1.3, shoulderShare: 0.56 }
/** Лямка платья без рукавов: шире бретели сарафана, но не как у комбинезона. */
const WIDE_STRAP: StrapSpec = { widthCm: 4, shoulderShare: 0.6 }

/** Отступ ленты от поверхности под ней, см. */
const STRAP_GAP_CM = 0.35
/** Рядов вдоль ленты и угол, на который лента заходит ниже края платья спереди и сзади. */
const STRAP_ROWS = 28
const STRAP_TUCK = 0.35
/** Окно поиска поверхности: полуширина по x (см) и по углу луча (рад). */
const WINDOW_X_CM = 1.6
const WINDOW_ANGLE = 0.12
/** Сколько раз сглаживать радиусы вдоль ленты: на скане мелкие ступеньки. */
const SMOOTH_PASSES = 3

/** Бретели по категории и названию; null — у вещи нет бретелей. */
export function strapSpecFor(category: Category, title = ''): StrapSpec | null {
  // Верх без рукавов (майка) держится на лямках, как платье без рукавов.
  if (sleeveLengthFor(category, title) === 'none') {
    return /бретел|strap/i.test(title) ? THIN_STRAP : WIDE_STRAP
  }
  if (category !== 'dress') return null
  return /бретел|сарафан|strap/i.test(title) ? THIN_STRAP : WIDE_STRAP
}

/** Вершины, по которым ложится лента: x, y, z подряд. */
export type PointCloud = Float32Array

/** Верхний край туловищной детали: высота и центр в плане (x, z). */
interface TopEdge {
  y: number
  centerX: number
  centerZ: number
  color: Rgb
}

/** Средняя высота, центр и цвет верхнего кольца детали. */
function topEdge(mesh: MeshData): TopEdge | null {
  const layout = mesh.layout
  if (!layout) return null
  const around = layout.columns - 1
  const base = layout.lastRow * layout.columns
  const sum = [0, 0, 0, 0, 0, 0]
  for (let k = 0; k < around; k += 1) {
    for (let axis = 0; axis < 3; axis += 1) {
      sum[axis] = sum[axis]! + (mesh.positions[(base + k) * 3 + axis] as number)
      sum[axis + 3] = sum[axis + 3]! + (mesh.colors[(base + k) * 3 + axis] as number)
    }
  }
  const mean = sum.map((value) => value / around)
  return {
    y: mean[1]!,
    centerX: mean[0]!,
    centerZ: mean[2]!,
    color: [mean[3]!, mean[4]!, mean[5]!],
  }
}

/** Полуширина плеч на высоте края и выше: самая дальняя от оси точка облака по x. */
export function shoulderHalfWidth(cloud: PointCloud, edge: { y: number; centerX: number }) {
  let widest = 0
  for (let index = 0; index < cloud.length; index += 3) {
    const y = cloud[index + 1] as number
    if (y < edge.y || y > edge.y + 25) continue
    widest = Math.max(widest, Math.abs((cloud[index] as number) - edge.centerX))
  }
  return widest
}

/**
 * Расстояние до поверхности по лучу из origin в плоскости x = origin.x под углом theta
 * (0 — вперёд, π/2 — вверх, π — назад): самая дальняя точка облака в узком окне вокруг
 * луча. null — в окне нет точек.
 */
export function reachAlongRay(cloud: PointCloud, origin: Vec3, theta: number): number | null {
  const dy = Math.sin(theta)
  const dz = Math.cos(theta)
  let best: number | null = null
  for (let index = 0; index < cloud.length; index += 3) {
    if (Math.abs((cloud[index] as number) - origin[0]) > WINDOW_X_CM) continue
    const py = (cloud[index + 1] as number) - origin[1]
    const pz = (cloud[index + 2] as number) - origin[2]
    const along = py * dy + pz * dz
    if (along <= 0) continue
    const aside = Math.abs(py * dz - pz * dy)
    if (aside > along * WINDOW_ANGLE) continue
    if (best === null || along > best) best = along
  }
  return best
}

/** Заполняет пропуски соседними значениями и сглаживает ряд. */
function smoothReaches(reaches: (number | null)[]): number[] {
  const known = reaches.flatMap((value, index) => (value === null ? [] : [[index, value]]))
  if (known.length === 0) return []
  let values = reaches.map((value, index) => {
    if (value !== null) return value
    // Ближайшее известное значение.
    let nearest = known[0] as number[]
    for (const pair of known)
      if (Math.abs(pair[0]! - index) < Math.abs(nearest[0]! - index)) nearest = pair
    return nearest[1]!
  })
  for (let pass = 0; pass < SMOOTH_PASSES; pass += 1) {
    const previous = values
    values = previous.map((value, index) =>
      // Сглаживание не втягивает ленту внутрь: значение не меньше исходного.
      Math.max(
        value,
        0.25 * (previous[index - 1] ?? value) + 0.5 * value + 0.25 * (previous[index + 1] ?? value),
      ),
    )
  }
  return values
}

/** Одна линия ленты в плоскости x: точки от переда через плечо к спинке. */
function strapLine(cloud: PointCloud, edge: TopEdge, x: number): Vec3[] | null {
  const origin: Vec3 = [x, edge.y, edge.centerZ]
  const thetas = Array.from(
    { length: STRAP_ROWS },
    (_, row) => -STRAP_TUCK + (row / (STRAP_ROWS - 1)) * (Math.PI + 2 * STRAP_TUCK),
  )
  const reaches = smoothReaches(thetas.map((theta) => reachAlongRay(cloud, origin, theta)))
  if (reaches.length === 0) return null
  return thetas.map((theta, row) => {
    const reach = (reaches[row] as number) + STRAP_GAP_CM
    return [x, edge.y + reach * Math.sin(theta), edge.centerZ + reach * Math.cos(theta)]
  })
}

/**
 * Две бретели платья поверх его туловищной детали torso. cloud — вершины туловища тела
 * (и надетых под платьем вещей); в облако добавляется и сама ткань платья, поэтому концы
 * ленты лежат на ткани, а не под ней.
 */
export function strapMeshes(spec: StrapSpec, torso: MeshData, cloud: PointCloud): MeshData[] {
  const edge = topEdge(torso)
  if (!edge) return []
  const merged = new Float32Array(cloud.length + torso.positions.length)
  merged.set(cloud)
  merged.set(torso.positions, cloud.length)
  const halfWidth = shoulderHalfWidth(cloud, edge)
  if (halfWidth <= 0) return []
  const columns = spec.widthCm > 3 ? 4 : 2
  return [1, -1].flatMap((side) => {
    const middle = edge.centerX + side * halfWidth * spec.shoulderShare
    const lines = Array.from({ length: columns }, (_, column) => {
      const offset = (column / (columns - 1) - 0.5) * spec.widthCm
      return strapLine(merged, edge, middle + offset)
    })
    if (lines.some((line) => line === null)) return []
    const across = lines as Vec3[][]
    const points = Array.from({ length: STRAP_ROWS }, (_, row) =>
      across.map((line) => line[row] as Vec3),
    )
    return [
      gridMesh({
        points,
        color: () => edge.color,
        outward: (row) => {
          const theta = -STRAP_TUCK + (row / (STRAP_ROWS - 1)) * (Math.PI + 2 * STRAP_TUCK)
          return [0, Math.sin(theta), Math.cos(theta)]
        },
      }),
    ]
  })
}

/** Вершины туловища, на которые ложатся бретели: скан (с надетыми вещами) или сечения. */
function torsoCloud(body: BodyModel, surface: BodySurface | undefined): PointCloud {
  if (!surface)
    return loftMesh(body.parts.torso.sections.map((section) => toRing(section, [1, 1, 1])))
      .positions
  const values: number[] = []
  const count = Math.min(surface.count, surface.parts.length)
  for (let vertex = 0; vertex < count; vertex += 1) {
    if (surface.parts[vertex] !== PART.torso) continue
    values.push(...surface.positions.subarray(vertex * 3, vertex * 3 + 3))
  }
  return new Float32Array(values)
}

/** Бретели или лямки платья поверх его туловищной детали; без тела — без бретелей. */
export function dressStraps(
  parts: GarmentPart[],
  meshes: MeshData[],
  spec: StrapSpec | null,
  body: BodyModel | undefined,
  surface: BodySurface | undefined,
): MeshData[] {
  const torso = meshes[parts.findIndex((part) => part.kind === 'torso')]
  if (!spec || !body || !torso) return []
  return strapMeshes(spec, torso, torsoCloud(body, surface))
}
