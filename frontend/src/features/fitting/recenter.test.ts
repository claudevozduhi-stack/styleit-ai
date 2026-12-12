// Тесты переноса контура сечения к другому центру.
import { describe, expect, it } from 'vitest'
import type { Section } from '../avatar/sections'
import { rayToOutline, recenterSection } from './recenter'

/** Круг радиуса radius с центром (centerX, centerZ), 48 радиусов. */
function circle(radius: number, centerX: number, centerZ: number): Section {
  return {
    y: 100,
    girth: 2 * Math.PI * radius,
    depthRatio: 1,
    centerX,
    centerZ,
    radii: Array.from({ length: 48 }, () => radius),
  }
}

describe('перенос контура к другому центру', () => {
  it('точки контура остаются на месте', () => {
    const moved = recenterSection(circle(10, 0, 0), 0, 3)
    expect(moved.centerZ).toBe(3)
    moved.radii!.forEach((radius, k) => {
      const angle = (2 * Math.PI * k) / 48
      const x = radius * Math.cos(angle)
      const z = 3 + radius * Math.sin(angle)
      // Точка лежит на исходной окружности с точностью до хорды многоугольника.
      expect(Math.abs(Math.hypot(x, z) - 10)).toBeLessThan(0.15)
    })
    // Вперёд (+Z) от нового центра ближе, назад — дальше.
    expect(moved.radii![12]!).toBeLessThan(moved.radii![36]!)
  })

  it('центр вне контура или сечение без скана — без изменений', () => {
    const section = circle(5, 0, 0)
    expect(recenterSection(section, 0, 20)).toBe(section)
    const plain: Section = { y: 1, girth: 30, depthRatio: 0.8, centerX: 0 }
    expect(recenterSection(plain, 0, 2)).toBe(plain)
  })

  it('луч из точки вне контура в другую сторону его не пересекает', () => {
    const square = [
      [1, 1],
      [-1, 1],
      [-1, -1],
      [1, -1],
    ] as const
    expect(rayToOutline(square, 0, 0, 0)).toBeCloseTo(1)
    expect(rayToOutline(square, 5, 0, 0)).toBeNull()
  })
})
