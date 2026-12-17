// Сетки аксессуаров из решётки точек: строки × столбцы, по столбцам решётка может быть
// замкнута (труба, лента, кольцо). Нормали считаются по треугольникам, развёртка — по
// номерам строк и столбцов. Чистые функции без three.js; координаты в сантиметрах.
import type { MeshData, Rgb } from '../../avatar/loft'
import { vertexNormals } from '../../avatar/humanMesh'

export type Vec3 = [number, number, number]

/** Решётка точек: rows[строка][столбец]. */
export type PointGrid = Vec3[][]

export interface GridMeshOptions {
  /** Замкнуть решётку по столбцам: последний столбец соединяется с первым. */
  closed: boolean
  /** Перевернуть треугольники: наружу смотрит другая сторона решётки. */
  flip?: boolean
}

/** Сетка из решётки точек одного цвета. Строки должны быть одной длины. */
export function gridMesh(grid: PointGrid, color: Rgb, options: GridMeshOptions): MeshData {
  const rows = grid.length
  const columns = grid[0]?.length ?? 0
  if (rows < 2 || columns < 2 || grid.some((row) => row.length !== columns)) {
    throw new RangeError('Решётка сетки должна быть не меньше 2×2 и прямоугольной')
  }
  const positions = new Float32Array(rows * columns * 3)
  const colors = new Float32Array(rows * columns * 3)
  const uvs = new Float32Array(rows * columns * 2)
  grid.forEach((row, rowIndex) =>
    row.forEach((point, column) => {
      const vertex = rowIndex * columns + column
      positions.set(point, vertex * 3)
      colors.set(color, vertex * 3)
      uvs.set([column / (columns - 1), rowIndex / (rows - 1)], vertex * 2)
    }),
  )
  const spans = options.closed ? columns : columns - 1
  const indices = new Uint32Array((rows - 1) * spans * 6)
  let cursor = 0
  for (let row = 0; row < rows - 1; row += 1) {
    for (let column = 0; column < spans; column += 1) {
      const next = (column + 1) % columns
      const a = row * columns + column
      const b = row * columns + next
      const c = (row + 1) * columns + column
      const d = (row + 1) * columns + next
      const quad = options.flip ? [a, b, c, b, d, c] : [a, c, b, b, c, d]
      indices.set(quad, cursor)
      cursor += 6
    }
  }
  return {
    positions,
    normals: vertexNormals(positions, indices, rows * columns),
    colors,
    uvs,
    indices,
  }
}

/** Сумма векторов с весами. */
export function combine(...terms: Array<[number, Vec3]>): Vec3 {
  const result: Vec3 = [0, 0, 0]
  for (const [weight, vector] of terms) {
    result[0] += weight * vector[0]
    result[1] += weight * vector[1]
    result[2] += weight * vector[2]
  }
  return result
}

/** Векторное произведение. */
export function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}

/** Вектор единичной длины (нулевой остаётся нулевым). */
export function unit(vector: Vec3): Vec3 {
  const length = Math.hypot(...vector)
  return length > 1e-9 ? [vector[0] / length, vector[1] / length, vector[2] / length] : [0, 0, 0]
}

/** Точка суперэллипса: угол → доли (-1..1) по двум осям. 2 — эллипс, больше — ближе к прямоугольнику. */
export function superellipse(angle: number, exponent: number): [number, number] {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const power = 2 / exponent
  return [Math.sign(cos) * Math.abs(cos) ** power, Math.sign(sin) * Math.abs(sin) ** power]
}

/** Положение и оси коробки: right — ширина, up — высота, out — глубина (наружу от тела). */
export interface BoxFrame {
  center: Vec3
  right: Vec3
  up: Vec3
  out: Vec3
}

/** Число точек по контуру сечения коробки и колец по высоте. */
const BOX_RING_POINTS = 32
const BOX_ROWS = 14
/** Доля высоты, на которой углы коробки скругляются сверху и снизу. */
const BOX_ROUND_SHARE = 0.18

/**
 * Коробка со скруглёнными рёбрами (корпус сумки): сечения-суперэллипсы по высоте, у верха
 * и низа сечение сходится к середине — дно и верх выпуклые, без острых рёбер.
 */
export function roundedBoxMesh(
  frame: BoxFrame,
  half: { width: number; height: number; depth: number },
  color: Rgb,
  exponent = 6,
): MeshData {
  const grid: PointGrid = []
  for (let row = 0; row <= BOX_ROWS; row += 1) {
    const t = row / BOX_ROWS
    const v = -1 + 2 * t
    // Сечение у крышек сжимается по дуге окружности: |v| → 1 — размер → 0.
    const edge = Math.max(0, (Math.abs(v) - (1 - BOX_ROUND_SHARE)) / BOX_ROUND_SHARE)
    const shrink = Math.sqrt(Math.max(1 - edge * edge, 0))
    const scale = row === 0 || row === BOX_ROWS ? 0 : Math.max(shrink, 0.05)
    const ring: Vec3[] = []
    for (let k = 0; k < BOX_RING_POINTS; k += 1) {
      const [across, deep] = superellipse((2 * Math.PI * k) / BOX_RING_POINTS, exponent)
      ring.push(
        combine(
          [1, frame.center],
          [across * half.width * scale, frame.right],
          [v * half.height, frame.up],
          [deep * half.depth * scale, frame.out],
        ),
      )
    }
    grid.push(ring)
  }
  return gridMesh(grid, color, { closed: true })
}

/**
 * Трубка вдоль ломаной (ручка, цепочка, жгут): круглое сечение радиусом radius, концы
 * открыты. Направление «вверх» сечения переносится вдоль пути без перекручивания.
 */
export function tubeMesh(path: Vec3[], radius: number, color: Rgb, sides = 10): MeshData {
  if (path.length < 2) throw new RangeError('Путь трубки — хотя бы две точки')
  const grid: PointGrid = []
  let normal: Vec3 | null = null
  path.forEach((point, index) => {
    const before = path[Math.max(index - 1, 0)] as Vec3
    const after = path[Math.min(index + 1, path.length - 1)] as Vec3
    const tangent = unit(combine([1, after], [-1, before]))
    const reference: Vec3 = Math.abs(tangent[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]
    const seed: Vec3 = normal ?? unit(cross(tangent, reference))
    // Перенос нормали: убираем из прежней нормали составляющую вдоль новой касательной.
    const projected = combine(
      [1, seed],
      [-(seed[0] * tangent[0] + seed[1] * tangent[1] + seed[2] * tangent[2]), tangent],
    )
    normal = unit(projected)
    const binormal = cross(tangent, normal)
    const ring: Vec3[] = []
    for (let k = 0; k < sides; k += 1) {
      const angle = (2 * Math.PI * k) / sides
      ring.push(
        combine(
          [1, point],
          [radius * Math.cos(angle), normal],
          [radius * Math.sin(angle), binormal],
        ),
      )
    }
    grid.push(ring)
  })
  // Кольца идут вдоль пути, точки — по кругу: без переворота наружу смотрела бы изнанка.
  return gridMesh(grid, color, { closed: true, flip: true })
}
