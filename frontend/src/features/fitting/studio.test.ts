// Тесты фотостудии: профиль циклорамы, градиент фона и контактная тень.
import { describe, expect, it } from 'vitest'
import {
  CYCLORAMA,
  backdropShade,
  contactShadowGrid,
  cycloramaProfile,
  ringPoints,
  type ContactShadowOptions,
} from './studio'

const options: ContactShadowOptions = {
  center: [0, 0],
  halfSize: 20,
  cells: 40,
  softness: 1,
  reach: 4,
  strength: 0.5,
}

/** Тёмность в ближайшей к (x, z) вершине решётки. */
function darknessAt(grid: ReturnType<typeof contactShadowGrid>, x: number, z: number): number {
  let best = 0
  let bestDistance = Infinity
  for (let vertex = 0; vertex < grid.darkness.length; vertex += 1) {
    const distance = Math.hypot(
      (grid.positions[vertex * 3] as number) - x,
      (grid.positions[vertex * 3 + 2] as number) - z,
    )
    if (distance < bestDistance) {
      bestDistance = distance
      best = grid.darkness[vertex] as number
    }
  }
  return best
}

describe('циклорама', () => {
  it('пол плавно переходит в стену: профиль без изломов и обратного хода', () => {
    const profile = cycloramaProfile()
    expect(profile[0]).toEqual([0, 0])
    const last = profile[profile.length - 1] as [number, number]
    expect(last).toEqual([CYCLORAMA.floorRadius + CYCLORAMA.coveRadius, CYCLORAMA.wallHeight])
    for (let index = 1; index < profile.length; index += 1) {
      const [radius, height] = profile[index] as [number, number]
      const [previousRadius, previousHeight] = profile[index - 1] as [number, number]
      expect(radius).toBeGreaterThanOrEqual(previousRadius)
      expect(height).toBeGreaterThanOrEqual(previousHeight)
    }
  })

  it('стена дальше самого дальнего положения камеры (4 м)', () => {
    expect(CYCLORAMA.floorRadius + CYCLORAMA.coveRadius).toBeGreaterThan(400)
  })

  it('под манекеном пол светлее, чем у края, а стена светлеет кверху', () => {
    const center = backdropShade(0, 0)[0]
    const edge = backdropShade(CYCLORAMA.floorRadius, 0)[0]
    const coveTop = backdropShade(
      CYCLORAMA.floorRadius + CYCLORAMA.coveRadius,
      CYCLORAMA.coveRadius,
    )
    const wallTop = backdropShade(
      CYCLORAMA.floorRadius + CYCLORAMA.coveRadius,
      CYCLORAMA.wallHeight,
    )
    expect(center).toBeGreaterThan(edge)
    expect(wallTop[0]).toBeGreaterThan(coveTop[0])
    for (const channel of wallTop) expect(channel).toBeLessThanOrEqual(1)
  })
})

describe('контактная тень', () => {
  it('темнее всего прямо под точкой у поверхности и гаснет в стороне', () => {
    const grid = contactShadowGrid([[0, 0, 0]], options)
    expect(darknessAt(grid, 0, 0)).toBeCloseTo(0.5, 5)
    expect(darknessAt(grid, 5, 0)).toBeLessThan(0.01)
  })

  it('высокая точка даёт тень слабее, а выше предела — никакой', () => {
    const low = contactShadowGrid([[0, 0.5, 0]], options)
    const high = contactShadowGrid([[0, 3, 0]], options)
    const above = contactShadowGrid([[0, 10, 0]], options)
    expect(darknessAt(high, 0, 0)).toBeLessThan(darknessAt(low, 0, 0))
    expect(Math.max(...above.darkness)).toBe(0)
  })

  it('густые точки не темнее одной: берётся самое тёмное пятно, а не сумма', () => {
    const single = contactShadowGrid([[0, 0, 0]], options)
    const dense = contactShadowGrid(
      Array.from({ length: 50 }, () => [0, 0, 0] as const),
      options,
    )
    expect(Math.max(...dense.darkness)).toBeCloseTo(Math.max(...single.darkness), 6)
  })

  it('треугольники решётки смотрят вверх', () => {
    const grid = contactShadowGrid([], { ...options, cells: 2 })
    expect(grid.indices).toHaveLength(2 * 2 * 6)
    const [a, b, c] = [0, 1, 2].map((offset) => (grid.indices[offset] as number) * 3)
    const ab = [0, 2].map(
      (axis) => (grid.positions[b! + axis] as number) - (grid.positions[a! + axis] as number),
    )
    const ac = [0, 2].map(
      (axis) => (grid.positions[c! + axis] as number) - (grid.positions[a! + axis] as number),
    )
    // Y-составляющая нормали: z(ab)·x(ac) − x(ab)·z(ac).
    expect(
      (ab[1] as number) * (ac[0] as number) - (ab[0] as number) * (ac[1] as number),
    ).toBeGreaterThan(0)
  })

  it('точки кольца лежат на окружности', () => {
    for (const point of ringPoints([3, -2], 10, 0.5, 16)) {
      expect(Math.hypot(point[0] - 3, point[2] + 2)).toBeCloseTo(10, 6)
      expect(point[1]).toBe(0.5)
    }
  })
})
