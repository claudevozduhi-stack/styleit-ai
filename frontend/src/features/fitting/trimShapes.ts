// Объёмные мелочи одежды в той же сетке, что и швы: пуговицы (низкие цилиндры) и шнурки
// (тонкие трубки вдоль поверхности). Строятся кодом.
import type { Rgb } from '../avatar/loft'
import type { TrimBuffer } from './seams'
import { normalize, subtract, type SurfacePoint, type Vec3 } from './surfacePath'

/** Векторное произведение. */
function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}

/** Точка center + a·x + b·y. */
function offsetPoint(center: Vec3, a: Vec3, b: Vec3, x: number, y: number): Vec3 {
  return [
    center[0] + a[0] * x + b[0] * y,
    center[1] + a[1] * x + b[1] * y,
    center[2] + a[2] * x + b[2] * y,
  ]
}

/** Два единичных вектора, перпендикулярных axis и друг другу. */
function basisAround(axis: Vec3): [Vec3, Vec3] {
  const helper: Vec3 = Math.abs(axis[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]
  const first = normalize(cross(axis, helper))
  return [first, cross(axis, first)]
}

/** Добавляет вершину с нормалью и цветом, возвращает её номер. */
function pushVertex(buffer: TrimBuffer, position: Vec3, normal: Vec3, color: Rgb): number {
  buffer.positions.push(...position)
  buffer.normals.push(...normal)
  buffer.colors.push(...color)
  return buffer.positions.length / 3 - 1
}

/**
 * Пуговица: низкий цилиндр на ткани, ось — нормаль поверхности. На лицевой стороне
 * два кольца: край чуть выше середины, как у настоящей пуговицы с углублением.
 */
export function addButton(
  buffer: TrimBuffer,
  point: SurfacePoint,
  radiusCm: number,
  color: Rgb,
  segments = 14,
): void {
  const axis = normalize(point.normal)
  const [a, b] = basisAround(axis)
  const base = offsetPoint(point.position, axis, axis, 0.02, 0)
  const rim = offsetPoint(point.position, axis, axis, 0.2, 0)
  const middle = offsetPoint(point.position, axis, axis, 0.15, 0)
  const sideStart = buffer.positions.length / 3
  for (let k = 0; k <= segments; k += 1) {
    const angle = (2 * Math.PI * k) / segments
    const radial = offsetPoint([0, 0, 0], a, b, Math.cos(angle), Math.sin(angle))
    pushVertex(
      buffer,
      offsetPoint(base, a, b, Math.cos(angle) * radiusCm, Math.sin(angle) * radiusCm),
      radial,
      color,
    )
    pushVertex(
      buffer,
      offsetPoint(rim, a, b, Math.cos(angle) * radiusCm, Math.sin(angle) * radiusCm),
      radial,
      color,
    )
  }
  for (let k = 0; k < segments; k += 1) {
    const low = sideStart + k * 2
    buffer.indices.push(low, low + 2, low + 1, low + 1, low + 2, low + 3)
  }
  // Лицевая сторона: веер от углублённой середины к краю.
  const center = pushVertex(buffer, middle, axis, color)
  const ringStart = buffer.positions.length / 3
  for (let k = 0; k <= segments; k += 1) {
    const angle = (2 * Math.PI * k) / segments
    pushVertex(
      buffer,
      offsetPoint(rim, a, b, Math.cos(angle) * radiusCm, Math.sin(angle) * radiusCm),
      axis,
      color,
    )
  }
  for (let k = 0; k < segments; k += 1)
    buffer.indices.push(center, ringStart + k, ringStart + k + 1)
}

/** Шнурок: трубка радиуса radiusCm вдоль линии по ткани, приподнятая на liftCm. */
export function addCord(
  buffer: TrimBuffer,
  path: SurfacePoint[],
  radiusCm: number,
  liftCm: number,
  color: Rgb,
  sides = 6,
): void {
  if (path.length < 2) return
  const start = buffer.positions.length / 3
  path.forEach((point, index) => {
    const before = path[Math.max(index - 1, 0)] as SurfacePoint
    const after = path[Math.min(index + 1, path.length - 1)] as SurfacePoint
    const tangent = normalize(subtract(after.position, before.position))
    const [a, b] = basisAround(tangent)
    const center = offsetPoint(point.position, point.normal, point.normal, liftCm, 0)
    for (let side = 0; side < sides; side += 1) {
      const angle = (2 * Math.PI * side) / sides
      const x = Math.cos(angle)
      const y = Math.sin(angle)
      pushVertex(
        buffer,
        offsetPoint(center, a, b, x * radiusCm, y * radiusCm),
        offsetPoint([0, 0, 0], a, b, x, y),
        color,
      )
    }
  })
  for (let index = 0; index + 1 < path.length; index += 1) {
    for (let side = 0; side < sides; side += 1) {
      const current = start + index * sides + side
      const next = start + index * sides + ((side + 1) % sides)
      buffer.indices.push(current, current + sides, next, next, current + sides, next + sides)
    }
  }
}
