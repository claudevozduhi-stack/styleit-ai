// Поперечные заломы ткани: волна по высоте, которая слегка «гуляет» по окружности.
// Амплитуда задаётся у каждого кольца массивом по направлениям (см. LoftRing.creases),
// здесь — только форма волны и смещение контура наружу. Чистые функции без three.js.

/** Шаг заломов по высоте, см: так собирается ткань у щиколотки, на локте и под коленом. */
export const CREASE_PERIOD_CM = 3.2

/**
 * Форма залома в точке (y, angle), 0..1: 1 — гребень складки, 0 — впадина между складками.
 * Фаза зависит от угла, поэтому заломы идут чуть наискось и волной, а не ровными кольцами;
 * второй множитель по высоте делает соседние заломы разной глубины. seed разводит узор
 * левой и правой детали, чтобы штанины не были зеркальными копиями.
 */
export function creaseWave(y: number, angle: number, seed: number): number {
  const phase =
    (2 * Math.PI * y) / CREASE_PERIOD_CM +
    1.4 * Math.sin(angle + seed) +
    1.3 * Math.sin(2 * angle + 0.7 + seed) +
    0.5 * Math.sin(3 * angle - 2 * seed)
  const ridge = 0.5 * (1 + Math.cos(phase))
  const unevenness = 0.65 + 0.35 * Math.sin(0.9 * y + seed)
  // Квадрат сужает гребни: залом — узкая складка между широкими пологими участками.
  return ridge * ridge * unevenness
}

/** Амплитуда заломов (см) в столбце k из segments; массив другой длины берётся по доле. */
export function creaseAmplitude(
  creases: readonly number[] | undefined,
  k: number,
  segments: number,
): number {
  if (!creases || creases.length === 0) return 0
  const index = Math.floor((k / segments) * creases.length) % creases.length
  return creases[index] ?? 0
}

/** Контур кольца с заломами и глубина залома в каждой его точке (см). */
export interface CreasedOutline {
  outline: Array<[number, number]>
  depths: number[]
}

/**
 * Отодвигает точки контура наружу от центра на глубину залома. Только наружу: ткань
 * собирается поверх того, что под ней, и не уходит внутрь тела или нижнего слоя.
 */
export function applyCreases(
  outline: Array<[number, number]>,
  center: readonly [number, number],
  y: number,
  creases: readonly number[] | undefined,
  seed: number,
): CreasedOutline {
  const segments = outline.length
  const depths: number[] = []
  const creased = outline.map(([x, z], k): [number, number] => {
    const angle = (2 * Math.PI * k) / segments
    const depth = creaseAmplitude(creases, k, segments) * creaseWave(y, angle, seed)
    depths.push(depth)
    const dx = x - center[0]
    const dz = z - center[1]
    const radius = Math.hypot(dx, dz)
    if (depth === 0 || radius === 0) return [x, z]
    const grow = (radius + depth) / radius
    return [center[0] + dx * grow, center[1] + dz * grow]
  })
  return { outline: creased, depths }
}
