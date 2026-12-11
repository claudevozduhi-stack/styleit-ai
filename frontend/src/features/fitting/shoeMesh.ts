// Сетка обуви по стопе тела. Стопа режется поперёк своей оси на станции от пятки до носка;
// на каждой станции берётся ширина стопы и её высота до верха обуви, вокруг них строится
// кольцо верха (скруглённый прямоугольник) и чуть более широкое низкое кольцо подошвы.
// Кольца сшиваются в оболочку, носок и пятка скруглены. У ботинок над стопой добавляется
// голенище по обхвату ноги. Подошва стоит на полу вокруг стопы, рост тела не меняется.
// Чистые функции без three.js; координаты в сантиметрах.
import { DEFAULT_LOFT, loftMesh, type LoftRing, type MeshData, type Rgb } from '../avatar/loft'
import { PART } from '../avatar/humanModel'
import { NO_FEATURES } from '../avatar/profile'
import type { BodyModel, BodySurface } from '../avatar/sections'
import { vertexNormals } from '../avatar/humanMesh'
import { hexToRgb } from './colors'
import {
  footAxis,
  footStations,
  footVertices,
  type FootAxis,
  type FootStation,
  type Vec3,
} from './footShape'
import type { FootwearSpec } from './footwear'

/** Сетки одного ботинка или туфли: верх (с голенищем) и подошва. */
export interface ShoeMeshes {
  upper: MeshData[]
  sole: MeshData
}

/** Число точек в кольце. */
const RING_POINTS = 40
/** Зазор верха вокруг стопы, см. */
const UPPER_CLEARANCE_CM = 0.45
/** Насколько подошва шире верха по бокам и длиннее спереди и сзади, см. */
const SOLE_LIP_CM = 0.35
/** Скругление носка и пятки: длина участка, где оболочка сходится, см. */
const TOE_ROUND_CM = 4.5
const HEEL_ROUND_CM = 3
/** Показатель суперэллипса: 4 — почти прямоугольник с мягкими углами. */
const UPPER_SHAPE = 4
const SOLE_SHAPE = 8
/** Голенище: зазор вокруг ноги и шаг колец по высоте, см. */
const SHAFT_CLEARANCE_CM = 0.9
const SHAFT_STEP_CM = 2

/** Доля размера кольца у носка и пятки: оболочка сходится плавно, без среза. */
export function endRounding(along: number, back: number, front: number): number {
  const toe = Math.min((front - along) / TOE_ROUND_CM, 1)
  const heel = Math.min((along - back) / HEEL_ROUND_CM, 1)
  const share = (value: number) => Math.sqrt(Math.max(1 - (1 - value) ** 2, 0))
  return Math.max(share(Math.max(toe, 0)) * share(Math.max(heel, 0)), 0.12)
}

/** Точка суперэллипса: угол → доли (-1..1) по ширине и высоте. */
function superellipse(angle: number, exponent: number): [number, number] {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const power = 2 / exponent
  return [Math.sign(cos) * Math.abs(cos) ** power, Math.sign(sin) * Math.abs(sin) ** power]
}

/** Кольцо в плоскости станции: центр и полуразмеры по ширине и высоте → точки мира. */
function stationRing(
  axis: FootAxis,
  along: number,
  side: number,
  halfWidth: number,
  bottom: number,
  top: number,
  exponent: number,
): Vec3[] {
  const middle = (bottom + top) / 2
  const halfHeight = (top - bottom) / 2
  return Array.from({ length: RING_POINTS }, (_, index) => {
    const [across, up] = superellipse((2 * Math.PI * index) / RING_POINTS, exponent)
    const offset = side + across * halfWidth
    return [
      axis.originX + axis.forwardX * along + axis.forwardZ * offset,
      middle + up * halfHeight,
      axis.originZ + axis.forwardZ * along - axis.forwardX * offset,
    ]
  })
}

/**
 * Оболочка из колец: соседние кольца сшиты треугольниками, концы закрыты веером к центру.
 * Треугольники смотрят наружу от центра оболочки (у выпуклой формы так видна только
 * лицевая сторона).
 */
export function shellMesh(rings: readonly Vec3[][], color: Rgb): MeshData {
  const points = rings.flat()
  const startCenter = centroid(rings[0] ?? [])
  const endCenter = centroid(rings[rings.length - 1] ?? [])
  const positions = [...points, startCenter, endCenter]
  const startIndex = points.length
  const endIndex = points.length + 1
  const triangles: Array<[number, number, number]> = []
  for (let ring = 0; ring < rings.length - 1; ring += 1) {
    for (let k = 0; k < RING_POINTS; k += 1) {
      const a = ring * RING_POINTS + k
      const b = ring * RING_POINTS + ((k + 1) % RING_POINTS)
      triangles.push([a, a + RING_POINTS, b], [b, a + RING_POINTS, b + RING_POINTS])
    }
  }
  const last = (rings.length - 1) * RING_POINTS
  for (let k = 0; k < RING_POINTS; k += 1) {
    const next = (k + 1) % RING_POINTS
    triangles.push([startIndex, k, next], [endIndex, last + next, last + k])
  }
  const center = centroid(positions)
  const indices = new Uint32Array(
    triangles.flatMap((triangle) => outward(triangle, positions, center)),
  )
  const flat = new Float32Array(positions.flat())
  const count = positions.length
  return {
    positions: flat,
    normals: vertexNormals(flat, indices, count),
    colors: new Float32Array(Array.from({ length: count }, () => color).flat()),
    uvs: new Float32Array(count * 2),
    indices,
  }
}

/** Центр набора точек. */
function centroid(points: readonly Vec3[]): Vec3 {
  const count = Math.max(points.length, 1)
  return [0, 1, 2].map(
    (axis) => points.reduce((sum, point) => sum + point[axis]!, 0) / count,
  ) as Vec3
}

/** Треугольник с обходом, при котором его нормаль смотрит от центра оболочки. */
function outward(
  triangle: [number, number, number],
  positions: readonly Vec3[],
  center: Vec3,
): number[] {
  const [a, b, c] = triangle.map((index) => positions[index] as Vec3) as [Vec3, Vec3, Vec3]
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
  const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
  const normal = [
    ab[1]! * ac[2]! - ab[2]! * ac[1]!,
    ab[2]! * ac[0]! - ab[0]! * ac[2]!,
    ab[0]! * ac[1]! - ab[1]! * ac[0]!,
  ]
  const middle = [0, 1, 2].map((axis) => (a[axis]! + b[axis]! + c[axis]!) / 3 - center[axis]!)
  const facing = normal[0]! * middle[0]! + normal[1]! * middle[1]! + normal[2]! * middle[2]!
  return facing >= 0 ? triangle : [triangle[0], triangle[2], triangle[1]]
}

/** Верх и подошва по станциям стопы. */
function footShells(
  stations: FootStation[],
  axis: FootAxis,
  spec: FootwearSpec,
): [MeshData, MeshData] {
  const back = stations[0]?.along ?? 0
  const front = stations[stations.length - 1]?.along ?? 0
  const upperRings: Vec3[][] = []
  const soleRings: Vec3[][] = []
  for (const station of stations) {
    const round = endRounding(station.along, back, front)
    const side = (station.left + station.right) / 2
    const halfWidth = (station.right - station.left) / 2 + UPPER_CLEARANCE_CM
    // Верх к носку опускается вместе со стопой, но не ниже края подошвы.
    const top = Math.max(station.top + UPPER_CLEARANCE_CM, spec.soleCm + 1.2)
    const upperTop = spec.soleCm * 0.5 + (top - spec.soleCm * 0.5) * Math.sqrt(round)
    upperRings.push(
      stationRing(axis, station.along, side, halfWidth * round, 0, upperTop, UPPER_SHAPE),
    )
    // Подошва у носка и пятки сходится мягче верха: она длиннее и шире.
    const soleRound = Math.max(round, 0.35)
    soleRings.push(
      stationRing(
        axis,
        station.along,
        side,
        (halfWidth + SOLE_LIP_CM) * soleRound,
        -0.05,
        spec.soleCm,
        SOLE_SHAPE,
      ),
    )
  }
  const upper = shellMesh(upperRings, hexToRgb(spec.upperHex))
  const sole = shellMesh(soleRings, hexToRgb(spec.soleHex))
  return [upper, sole]
}

/**
 * Голенище ботинка: кольца по обхвату ноги от щиколотки вверх. Радиус в каждом
 * направлении — самая дальняя точка ноги в этом секторе плюс зазор; открытый верх с
 * толщиной кожи.
 */
function shaftMesh(
  surface: BodySurface,
  part: number,
  from: number,
  to: number,
  color: Rgb,
): MeshData {
  const segments = DEFAULT_LOFT.radialSegments
  const rings: LoftRing[] = []
  for (let y = from; y <= to + 1e-6; y += SHAFT_STEP_CM) {
    const band = footVertices(surface, part, y + SHAFT_STEP_CM).filter(
      (point) => point[1] >= y - SHAFT_STEP_CM,
    )
    const centerX = band.reduce((sum, point) => sum + point[0], 0) / Math.max(band.length, 1)
    const centerZ = band.reduce((sum, point) => sum + point[2], 0) / Math.max(band.length, 1)
    const radii = Array.from({ length: segments }, () => 0)
    for (const [x, , z] of band) {
      const angle = (Math.atan2(z - centerZ, x - centerX) + 2 * Math.PI) % (2 * Math.PI)
      const sector = Math.floor((angle / (2 * Math.PI)) * segments) % segments
      radii[sector] = Math.max(radii[sector] as number, Math.hypot(x - centerX, z - centerZ))
    }
    const mean = radii.reduce((sum, radius) => sum + radius, 0) / segments
    // Пустые сектора и острые выступы сглаживаются по соседям: голенище — гладкая труба.
    const smooth = radii.map((radius, index) => {
      const neighbours = [-2, -1, 0, 1, 2].map(
        (shift) => radii[(index + shift + segments) % segments] as number,
      )
      return Math.max(...neighbours, mean * 0.8, radius) + SHAFT_CLEARANCE_CM
    })
    const average = smooth.reduce((sum, radius) => sum + radius, 0) / segments
    rings.push({
      y,
      a: average,
      b: average,
      centerX,
      centerZ,
      color,
      features: NO_FEATURES,
      foldDepth: 0,
      radii: smooth,
    })
  }
  return loftMesh(rings, {
    ...DEFAULT_LOFT,
    capBottom: false,
    capTop: false,
    edgeThickness: 0.3,
  })
}

/** Пара обуви по стопам тела; без поверхности тела (процедурная фигура) — пусто. */
export function shoeMeshes(body: BodyModel, spec: FootwearSpec): ShoeMeshes[] {
  const surface = body.surface
  if (!surface) return []
  const ankleY = body.landmarks.ankleY
  return [PART.legPositiveX, PART.legNegativeX].map((part) => {
    // Ось — по нижней части стопы, где нет голени.
    const axis = footAxis(footVertices(surface, part, ankleY * 0.5))
    const limit = ankleY * spec.upperShare
    const stations = footStations(footVertices(surface, part, limit), axis)
    const [upper, sole] = footShells(
      stations.map((station) => ({ ...station, top: Math.min(station.top, limit) })),
      axis,
      spec,
    )
    if (spec.shaftCm <= 0) return { upper: [upper], sole }
    const shaft = shaftMesh(
      surface,
      part,
      ankleY * 0.8,
      ankleY + spec.shaftCm,
      hexToRgb(spec.upperHex),
    )
    return { upper: [upper, shaft], sole }
  })
}
