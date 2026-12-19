// Сетки аксессуаров из колец точек: ремешок сумки вдоль пути, корпус сумки, козырёк кепки,
// узел платка. Соседние кольца сшиваются треугольниками, концы закрываются веером. Лицевая
// сторона каждого треугольника смотрит от оси своего участка, поэтому годится и для
// изогнутых форм (ремешок через плечо), у которых общий центр лежит снаружи.
// Чистые функции без three.js; координаты в сантиметрах.
import type { MeshData, Rgb } from '../../avatar/loft'
import { vertexNormals } from '../../avatar/humanMesh'
import type { Vec3 } from '../footShape'

/** Разность векторов. */
export function sub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

/** Сумма векторов, второй умножается на scale. */
export function addScaled(a: Vec3, b: Vec3, scale: number): Vec3 {
  return [a[0] + b[0] * scale, a[1] + b[1] * scale, a[2] + b[2] * scale]
}

/** Векторное произведение. */
export function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}

/** Скалярное произведение. */
export function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

/** Единичный вектор того же направления (нулевой остаётся нулевым). */
export function normalize(v: Vec3): Vec3 {
  const length = Math.hypot(v[0], v[1], v[2])
  return length > 0 ? [v[0] / length, v[1] / length, v[2] / length] : [0, 0, 0]
}

/** Центр набора точек. */
export function centroid(points: readonly Vec3[]): Vec3 {
  const count = Math.max(points.length, 1)
  const sum = points.reduce<Vec3>((acc, point) => addScaled(acc, point, 1), [0, 0, 0])
  return [sum[0] / count, sum[1] / count, sum[2] / count]
}

/** Треугольник лицевой стороной от точки inside: при необходимости меняет порядок вершин. */
function facingAway(
  triangle: [number, number, number],
  positions: readonly Vec3[],
  inside: Vec3,
): [number, number, number] {
  const [a, b, c] = triangle.map((index) => positions[index] as Vec3) as [Vec3, Vec3, Vec3]
  const normal = cross(sub(b, a), sub(c, a))
  const middle = centroid([a, b, c])
  return dot(normal, sub(middle, inside)) >= 0 ? triangle : [triangle[0], triangle[2], triangle[1]]
}

/**
 * Замкнутая оболочка из колец (во всех кольцах одинаковое число точек): участок между
 * двумя кольцами ориентируется от их общего центра, крышки — от соседнего кольца.
 */
export function ringsMesh(rings: readonly Vec3[][], color: Rgb, closeEnds = true): MeshData {
  const size = rings[0]?.length ?? 0
  const points = rings.flat()
  const centers = rings.map((ring) => centroid(ring))
  const positions: Vec3[] = [...points]
  const triangles: Array<[number, number, number]> = []
  for (let ring = 0; ring < rings.length - 1; ring += 1) {
    const inside = centroid([centers[ring] as Vec3, centers[ring + 1] as Vec3])
    for (let k = 0; k < size; k += 1) {
      const a = ring * size + k
      const b = ring * size + ((k + 1) % size)
      triangles.push(facingAway([a, a + size, b], positions, inside))
      triangles.push(facingAway([b, a + size, b + size], positions, inside))
    }
  }
  if (closeEnds && rings.length > 1) {
    const ends: Array<[number, number]> = [
      [0, 1],
      [rings.length - 1, rings.length - 2],
    ]
    for (const [ring, neighbor] of ends) {
      const centerIndex = positions.length
      positions.push(centers[ring] as Vec3)
      for (let k = 0; k < size; k += 1) {
        const triangle: [number, number, number] = [
          centerIndex,
          ring * size + k,
          ring * size + ((k + 1) % size),
        ]
        triangles.push(facingAway(triangle, positions, centers[neighbor] as Vec3))
      }
    }
  }
  const flat = new Float32Array(positions.flat())
  const indices = new Uint32Array(triangles.flat())
  return {
    positions: flat,
    normals: vertexNormals(flat, indices, positions.length),
    colors: new Float32Array(positions.flatMap(() => [...color])),
    uvs: new Float32Array(positions.length * 2),
    indices,
  }
}

/** Точка суперэллипса: угол → доли (-1..1) по двум осям сечения. */
export function superellipse(angle: number, exponent: number): [number, number] {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const power = 2 / exponent
  return [Math.sign(cos) * Math.abs(cos) ** power, Math.sign(sin) * Math.abs(sin) ** power]
}

/** Сечение ремешка: полуширина, полутолщина и скругление углов (показатель суперэллипса). */
export interface StrapSection {
  halfWidth: number
  halfThickness: number
  exponent: number
}

/** Точек в сечении ремешка. */
const STRAP_POINTS = 12

/**
 * Ремешок вдоль пути: в каждой точке пути — скруглённый прямоугольник, широкая сторона
 * которого лежит вдоль поверхности (нормаль поверхности задаёт outward в точке пути).
 * widthScale меняет ширину вдоль пути (доля пути 0..1), например у сужающегося конца платка.
 */
export function strapMesh(
  path: readonly Vec3[],
  outward: readonly Vec3[],
  section: StrapSection,
  color: Rgb,
  widthScale: (share: number) => number = () => 1,
): MeshData {
  const rings = path.map((point, index) => {
    const previous = path[Math.max(index - 1, 0)] as Vec3
    const next = path[Math.min(index + 1, path.length - 1)] as Vec3
    const tangent = normalize(sub(next, previous))
    const normal = normalize(outward[index] as Vec3)
    // Ось ширины перпендикулярна и пути, и нормали поверхности.
    const across = normalize(cross(tangent, normal))
    const halfWidth = section.halfWidth * widthScale(index / Math.max(path.length - 1, 1))
    return Array.from({ length: STRAP_POINTS }, (_, k) => {
      const [u, v] = superellipse((2 * Math.PI * k) / STRAP_POINTS, section.exponent)
      return addScaled(addScaled(point, across, u * halfWidth), normal, v * section.halfThickness)
    })
  })
  return ringsMesh(rings, color)
}

/** Сглаживает путь (фильтр [1, 2, 1]), концы на месте: ремешок без изломов. */
export function smoothPath(path: readonly Vec3[], passes: number): Vec3[] {
  let current = [...path]
  for (let pass = 0; pass < passes; pass += 1) {
    current = current.map((point, index) => {
      const before = current[index - 1]
      const after = current[index + 1]
      if (!before || !after) return point
      return [0, 1, 2].map(
        (axis) => 0.25 * before[axis]! + 0.5 * point[axis]! + 0.25 * after[axis]!,
      ) as Vec3
    })
  }
  return current
}

/** Ломаная с равным шагом не больше stepCm: углы пути сглаживаются плавнее. */
export function resamplePath(path: readonly Vec3[], stepCm: number): Vec3[] {
  const result: Vec3[] = []
  for (let index = 0; index < path.length - 1; index += 1) {
    const from = path[index] as Vec3
    const to = path[index + 1] as Vec3
    const length = Math.hypot(...sub(to, from))
    const steps = Math.max(Math.ceil(length / stepCm), 1)
    for (let step = 0; step < steps; step += 1) {
      result.push(addScaled(from, sub(to, from), step / steps))
    }
  }
  const last = path[path.length - 1]
  if (last) result.push(last)
  return result
}
