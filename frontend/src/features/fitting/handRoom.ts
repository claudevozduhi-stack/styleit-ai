// Место для кистей: опущенная рука касается бедра, и ткань широкого пальто, платья или юбки
// у кисти чуть вминается внутрь, а не проходит сквозь пальцы. Чистые функции без three.js.
import { gridNormals, smoothNormalsVertically } from '../avatar/loftGrid'
import { partRows, type MeshData } from '../avatar/loft'
import { PART } from '../avatar/humanModel'
import type { BodySurface } from '../avatar/sections'
import { ringCenter, spreadPushes } from './bodyClearance'

/** Зазор между тканью и кистью, см. */
export const HAND_GAP_CM = 0.5
/** Длина кисти как доля роста (от запястья до кончика среднего пальца ~ 10,8 %). */
const HAND_LENGTH_SHARE = 0.11
/** Полуширина окна поиска вершин кисти по высоте и глубине, см. */
const WINDOW_CM = 1.2

/** Вершины одной кисти: x, y, z подряд и сторона (+1 — при x > 0). */
export interface HandCloud {
  side: 1 | -1
  points: Float32Array
}

/** Вершины кистей тела: нижняя часть каждой руки длиной HAND_LENGTH_SHARE роста. */
export function handClouds(surface: BodySurface, heightCm: number): HandCloud[] {
  const reach = HAND_LENGTH_SHARE * heightCm
  return ([1, -1] as const).map((side) => {
    const part = side > 0 ? PART.armPositiveX : PART.armNegativeX
    let lowest = Infinity
    for (let vertex = 0; vertex < surface.count; vertex += 1) {
      if (surface.parts[vertex] === part) {
        lowest = Math.min(lowest, surface.positions[vertex * 3 + 1] as number)
      }
    }
    const values: number[] = []
    for (let vertex = 0; vertex < surface.count; vertex += 1) {
      const y = surface.positions[vertex * 3 + 1] as number
      if (surface.parts[vertex] !== part || y > lowest + reach) continue
      values.push(
        surface.positions[vertex * 3] as number,
        y,
        surface.positions[vertex * 3 + 2] as number,
      )
    }
    return { side, points: Float32Array.from(values) }
  })
}

/**
 * Самая внутренняя (ближе к середине тела) точка кисти около высоты y и глубины z, как
 * значение side·x; null — кисти там нет.
 */
export function innerHandEdge(hand: HandCloud, y: number, z: number): number | null {
  let inner: number | null = null
  for (let index = 0; index < hand.points.length; index += 3) {
    if (Math.abs((hand.points[index + 1] as number) - y) > WINDOW_CM) continue
    if (Math.abs((hand.points[index + 2] as number) - z) > WINDOW_CM) continue
    const across = (hand.points[index] as number) * hand.side
    inner = inner === null ? across : Math.min(inner, across)
  }
  return inner
}

/** Насколько вершину ткани (x, y, z) надо утянуть к середине, чтобы она не задела кисть. */
function pullFor(hands: HandCloud[], x: number, y: number, z: number): number {
  for (const hand of hands) {
    if (x * hand.side <= 0) continue
    const inner = innerHandEdge(hand, y, z)
    if (inner === null) continue
    return Math.max(x * hand.side - (inner - HAND_GAP_CM), 0)
  }
  return 0
}

/**
 * Вминает ткань детали внутрь у кистей: вершины колец, попавшие на кисть или ближе
 * HAND_GAP_CM, утягиваются к центру кольца, вмятина плавно сходит к соседям.
 */
export function yieldToHands(mesh: MeshData, hands: HandCloud[]): MeshData {
  const layout = mesh.layout
  if (!layout || hands.every((hand) => hand.points.length === 0)) return mesh
  const { columns, firstRow, lastRow, rows } = layout
  const around = columns - 1
  const pulls = new Float32Array(rows * around)
  for (let row = firstRow; row <= lastRow; row += 1) {
    for (let k = 0; k < around; k += 1) {
      const offset = (row * columns + k) * 3
      const [x, y, z] = [0, 1, 2].map((axis) => mesh.positions[offset + axis] as number) as [
        number,
        number,
        number,
      ]
      pulls[row * around + k] = pullFor(hands, x, y, z)
    }
  }
  if (!pulls.some((value) => value > 0)) return mesh
  spreadPushes(pulls, rows, around)
  const positions = mesh.positions.slice()
  for (let row = 0; row < rows; row += 1) {
    const [centerX, , centerZ] = ringCenter(mesh.positions, row, columns)
    for (let k = 0; k <= around; k += 1) {
      const pull = pulls[row * around + (k % around)] as number
      if (pull <= 0) continue
      const offset = (row * columns + k) * 3
      const dx = (positions[offset] as number) - centerX
      const dz = (positions[offset + 2] as number) - centerZ
      const radius = Math.hypot(dx, dz) || 1
      // Тянем по радиусу так, чтобы поперечная составляющая уменьшилась на pull.
      const across = Math.abs(dx) / radius || 1
      const shrink = Math.min(pull / across, radius * 0.5)
      positions[offset] = centerX + (dx / radius) * (radius - shrink)
      positions[offset + 2] = centerZ + (dz / radius) * (radius - shrink)
    }
  }
  const gridPositions = Array.from(positions.subarray(0, rows * columns * 3))
  const normals = mesh.normals.slice()
  const raw = gridNormals(gridPositions, rows, around)
  normals.set(smoothNormalsVertically(raw, rows, columns, undefined, partRows(layout)))
  return { ...mesh, positions, normals }
}
