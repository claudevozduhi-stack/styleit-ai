// Перенос контура сечения к другому центру: радиусы по тем же равным углам, но от новой
// точки. Нужен, чтобы сравнивать сечения туловища «по одному отвесу»: у тела центр
// сечения уходит назад у талии (прогиб поясницы), и ткань, которая сравнивает радиусы от
// собственных центров, заходит во впадину талии спереди. Чистые функции без three.js.
import type { Section } from '../avatar/sections'

/** Точки контура по радиусам от центра (углы равные, с +X к +Z). */
function outlinePoints(radii: readonly number[], centerX: number, centerZ: number) {
  const count = radii.length
  return radii.map((radius, k) => {
    const angle = (2 * Math.PI * k) / count
    return [centerX + radius * Math.cos(angle), centerZ + radius * Math.sin(angle)] as const
  })
}

/**
 * Расстояние от точки (x, z) до контура вдоль луча под углом angle: дальнее пересечение
 * луча с ломаной контура. null — луч контур не пересекает (точка вне контура).
 */
export function rayToOutline(
  points: ReadonlyArray<readonly [number, number]>,
  x: number,
  z: number,
  angle: number,
): number | null {
  const dx = Math.cos(angle)
  const dz = Math.sin(angle)
  let best: number | null = null
  for (let index = 0; index < points.length; index += 1) {
    const [ax, az] = points[index] as readonly [number, number]
    const [bx, bz] = points[(index + 1) % points.length] as readonly [number, number]
    const ex = bx - ax
    const ez = bz - az
    const denominator = dx * ez - dz * ex
    if (Math.abs(denominator) < 1e-9) continue
    // Решение x + t·d = a + s·e: t — вдоль луча, s — доля ребра.
    const t = ((ax - x) * ez - (az - z) * ex) / denominator
    const s = ((ax - x) * dz - (az - z) * dx) / denominator
    if (t > 0 && s >= 0 && s <= 1) best = best === null ? t : Math.max(best, t)
  }
  return best
}

/**
 * Сечение с тем же контуром, но радиусами от центра (centerX, centerZ). Сечение без скана
 * (без radii) или с центром вне контура возвращается без изменений.
 */
export function recenterSection(section: Section, centerX: number, centerZ: number): Section {
  const radii = section.radii
  if (!radii || radii.length < 3) return section
  const points = outlinePoints(radii, section.centerX, section.centerZ ?? 0)
  const moved: number[] = []
  for (let k = 0; k < radii.length; k += 1) {
    const distance = rayToOutline(points, centerX, centerZ, (2 * Math.PI * k) / radii.length)
    if (distance === null) return section
    moved.push(distance)
  }
  return { ...section, centerX, centerZ, radii: moved }
}
