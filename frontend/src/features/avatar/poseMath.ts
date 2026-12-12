// Векторная математика для позы тела: повороты вершин вокруг оси (формула Родрига).
// Чистые функции без three.js, чтобы их можно было тестировать.

/** Точка или направление в пространстве тела, см. */
export type Vec3 = [number, number, number]

/** Разность векторов a − b. */
export function subtract(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

/** Скалярное произведение. */
export function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

/** Векторное произведение a × b. */
export function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}

/** Единичный вектор того же направления; нулевой вектор — ошибка данных позы. */
export function normalize(vector: Vec3): Vec3 {
  const length = Math.hypot(vector[0], vector[1], vector[2])
  if (length === 0) throw new RangeError('Нулевое направление: позу нельзя построить')
  return [vector[0] / length, vector[1] / length, vector[2] / length]
}

/** Составляющая вектора, перпендикулярная единичной оси. */
export function acrossAxis(vector: Vec3, axis: Vec3): Vec3 {
  const along = dot(vector, axis)
  return [vector[0] - axis[0] * along, vector[1] - axis[1] * along, vector[2] - axis[2] * along]
}

/**
 * Угол поворота вокруг единичной оси, который переводит направление from в направление to
 * (оба берутся в плоскости, перпендикулярной оси), со знаком по правилу правой руки.
 */
export function signedAngleAround(from: Vec3, to: Vec3, axis: Vec3): number {
  const start = acrossAxis(from, axis)
  const end = acrossAxis(to, axis)
  return Math.atan2(dot(axis, cross(start, end)), dot(start, end))
}

/** Угол между двумя направлениями, рад. */
export function angleBetween(a: Vec3, b: Vec3): number {
  const cosine = dot(normalize(a), normalize(b))
  return Math.acos(Math.min(Math.max(cosine, -1), 1))
}

/** Вектор, повёрнутый вокруг единичной оси на угол (формула Родрига). */
export function rotateVector(vector: Vec3, axis: Vec3, angle: number): Vec3 {
  const cosine = Math.cos(angle)
  const sine = Math.sin(angle)
  const turn = cross(axis, vector)
  const along = dot(axis, vector) * (1 - cosine)
  return [
    vector[0] * cosine + turn[0] * sine + axis[0] * along,
    vector[1] * cosine + turn[1] * sine + axis[1] * along,
    vector[2] * cosine + turn[2] * sine + axis[2] * along,
  ]
}

/** Поворачивает вершину vertex массива позиций вокруг оси через точку pivot (на месте). */
export function rotateVertex(
  positions: Float32Array,
  vertex: number,
  pivot: Vec3,
  axis: Vec3,
  angle: number,
): void {
  const offset = vertex * 3
  const point: Vec3 = [
    (positions[offset] as number) - pivot[0],
    (positions[offset + 1] as number) - pivot[1],
    (positions[offset + 2] as number) - pivot[2],
  ]
  const turned = rotateVector(point, axis, angle)
  positions[offset] = pivot[0] + turned[0]
  positions[offset + 1] = pivot[1] + turned[1]
  positions[offset + 2] = pivot[2] + turned[2]
}

/** Плавная ступенька 0..1 (smoothstep): без излома на концах. */
export function smoothStep(value: number): number {
  const clamped = Math.min(Math.max(value, 0), 1)
  return clamped * clamped * (3 - 2 * clamped)
}

/**
 * Направление наибольшего разброса облака точек (главная ось): собственный вектор
 * ковариации с наибольшим собственным значением, метод вращений Якоби.
 */
export function widestAxis(points: Vec3[]): Vec3 {
  if (points.length < 3) throw new RangeError('Мало точек, чтобы найти главную ось')
  const center: Vec3 = [0, 0, 0]
  for (const point of points) for (let axis = 0; axis < 3; axis += 1) center[axis]! += point[axis]!
  for (let axis = 0; axis < 3; axis += 1) center[axis] = center[axis]! / points.length
  const matrix = [0, 0, 0, 0, 0, 0, 0, 0, 0]
  for (const point of points) {
    const offset = subtract(point, center)
    for (let row = 0; row < 3; row += 1) {
      for (let column = 0; column < 3; column += 1) {
        matrix[row * 3 + column]! += offset[row]! * offset[column]!
      }
    }
  }
  const vectors = [1, 0, 0, 0, 1, 0, 0, 0, 1]
  for (let sweep = 0; sweep < 24; sweep += 1) {
    for (const [p, q] of [
      [0, 1],
      [0, 2],
      [1, 2],
    ] as const)
      jacobiRotate(matrix, vectors, p, q)
  }
  const values = [matrix[0]!, matrix[4]!, matrix[8]!]
  const largest = values.indexOf(Math.max(...values))
  return normalize([vectors[largest]!, vectors[3 + largest]!, vectors[6 + largest]!])
}

/** Один поворот Якоби, обнуляющий элемент (p, q) симметричной матрицы 3×3 (на месте). */
function jacobiRotate(matrix: number[], vectors: number[], p: number, q: number): void {
  const offDiagonal = matrix[p * 3 + q]!
  if (Math.abs(offDiagonal) < 1e-12) return
  const theta = (matrix[q * 3 + q]! - matrix[p * 3 + p]!) / (2 * offDiagonal)
  const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1))
  const c = 1 / Math.sqrt(t * t + 1)
  const s = t * c
  for (let k = 0; k < 3; k += 1) {
    const kp = matrix[k * 3 + p]!
    const kq = matrix[k * 3 + q]!
    matrix[k * 3 + p] = c * kp - s * kq
    matrix[k * 3 + q] = s * kp + c * kq
  }
  for (let k = 0; k < 3; k += 1) {
    const pk = matrix[p * 3 + k]!
    const qk = matrix[q * 3 + k]!
    matrix[p * 3 + k] = c * pk - s * qk
    matrix[q * 3 + k] = s * pk + c * qk
  }
  for (let k = 0; k < 3; k += 1) {
    const kp = vectors[k * 3 + p]!
    const kq = vectors[k * 3 + q]!
    vectors[k * 3 + p] = c * kp - s * kq
    vectors[k * 3 + q] = s * kp + c * kq
  }
}
