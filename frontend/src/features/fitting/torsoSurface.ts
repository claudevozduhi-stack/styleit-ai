// Поверхность туловища готовой вещи кольцами: по ней капюшон, воротник и лацканы
// ложатся на ткань, а не проходят сквозь неё. Чистые функции без three.js.
import type { MeshData, Rgb } from '../avatar/loft'
import type { Vec3 } from './surfacePath'

/** Кольцо туловища вещи: высота, центр и расстояние до ткани по равным углам. */
export interface SurfaceRing {
  y: number
  center: [number, number]
  radii: number[]
  colors: Rgb[]
}

/** Поверхность туловища вещи кольцами снизу вверх (только сама деталь, без подгибов). */
export function torsoRings(mesh: MeshData): SurfaceRing[] {
  const layout = mesh.layout
  if (!layout) return []
  const around = layout.columns - 1
  const rings: SurfaceRing[] = []
  for (let row = layout.firstRow; row <= layout.lastRow; row += 1) {
    const base = row * layout.columns
    const read = (array: Float32Array, k: number, axis: number) =>
      array[(base + k) * 3 + axis] as number
    let x = 0
    let y = 0
    let z = 0
    for (let k = 0; k < around; k += 1) {
      x += read(mesh.positions, k, 0)
      y += read(mesh.positions, k, 1)
      z += read(mesh.positions, k, 2)
    }
    const center: [number, number] = [x / around, z / around]
    const columns = Array.from({ length: around }, (_, k) => k)
    rings.push({
      y: y / around,
      center,
      radii: columns.map((k) =>
        Math.hypot(read(mesh.positions, k, 0) - center[0], read(mesh.positions, k, 2) - center[1]),
      ),
      colors: columns.map((k) => [
        read(mesh.colors, k, 0),
        read(mesh.colors, k, 1),
        read(mesh.colors, k, 2),
      ]),
    })
  }
  return rings
}

/** Значение массива по углу с линейной интерполяцией между соседними направлениями. */
function byAngle(values: readonly number[], angle: number): number {
  const count = values.length
  const position = ((((angle / (2 * Math.PI)) % 1) + 1) % 1) * count
  const index = Math.floor(position)
  const t = position - index
  const first = values[index % count] as number
  return first + ((values[(index + 1) % count] as number) - first) * t
}

/** Два кольца вокруг высоты y и доля между ними (высота ограничена деталью). */
function bracket(rings: SurfaceRing[], y: number): [SurfaceRing, SurfaceRing, number] {
  const upper = rings.findIndex((ring) => ring.y >= y)
  const top = rings[rings.length - 1] as SurfaceRing
  const below = upper <= 0 ? (rings[0] as SurfaceRing) : (rings[upper - 1] as SurfaceRing)
  const above = upper < 0 ? top : (rings[upper] as SurfaceRing)
  const span = above.y - below.y
  return [below, above, span > 0 ? Math.min(Math.max((y - below.y) / span, 0), 1) : 0]
}

/** Центр туловища вещи на высоте y (x, z). */
export function centerAt(rings: SurfaceRing[], y: number): [number, number] {
  const [below, above, t] = bracket(rings, y)
  return [
    below.center[0] + (above.center[0] - below.center[0]) * t,
    below.center[1] + (above.center[1] - below.center[1]) * t,
  ]
}

/** Точка ткани туловища на высоте y в направлении angle, отодвинутая наружу на lift. */
export function surfacePoint(rings: SurfaceRing[], y: number, angle: number, lift = 0): Vec3 {
  const [below, above, t] = bracket(rings, y)
  const first = byAngle(below.radii, angle)
  const radius = first + (byAngle(above.radii, angle) - first) * t + lift
  const [centerX, centerZ] = centerAt(rings, y)
  return [centerX + radius * Math.cos(angle), y, centerZ + radius * Math.sin(angle)]
}

/** Расстояние точки от оси туловища вещи на её высоте, по горизонтали. */
export function distanceFromAxis(rings: SurfaceRing[], point: Vec3): number {
  const [centerX, centerZ] = centerAt(rings, point[1])
  return Math.hypot(point[0] - centerX, point[2] - centerZ)
}
