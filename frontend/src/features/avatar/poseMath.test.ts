// Тесты векторной математики позы: поворот Родрига, углы и главная ось облака точек.
import { describe, expect, it } from 'vitest'
import {
  angleBetween,
  rotateVector,
  rotateVertex,
  signedAngleAround,
  smoothStep,
  widestAxis,
  type Vec3,
} from './poseMath'

describe('повороты', () => {
  it('поворот на 90° вокруг Z переводит X в Y', () => {
    const turned = rotateVector([1, 0, 0], [0, 0, 1], Math.PI / 2)
    expect(turned[0]).toBeCloseTo(0)
    expect(turned[1]).toBeCloseTo(1)
    expect(turned[2]).toBeCloseTo(0)
  })

  it('поворот вершины вокруг оси через точку сохраняет расстояние до неё', () => {
    const positions = new Float32Array([3, 0, 0])
    rotateVertex(positions, 0, [1, 0, 0], [0, 1, 0], 1.1)
    expect(Math.hypot(positions[0]! - 1, positions[1]!, positions[2]!)).toBeCloseTo(2, 5)
  })

  it('угол со знаком вокруг оси и угол между направлениями', () => {
    expect(signedAngleAround([1, 0, 0], [0, 1, 0], [0, 0, 1])).toBeCloseTo(Math.PI / 2)
    expect(signedAngleAround([1, 0, 0], [0, -1, 0], [0, 0, 1])).toBeCloseTo(-Math.PI / 2)
    expect(angleBetween([1, 0, 0], [1, 1, 0])).toBeCloseTo(Math.PI / 4)
  })

  it('плавная ступенька ограничена 0..1', () => {
    expect(smoothStep(-1)).toBe(0)
    expect(smoothStep(0.5)).toBeCloseTo(0.5)
    expect(smoothStep(2)).toBe(1)
  })
})

describe('главная ось облака точек', () => {
  it('у вытянутого вдоль диагонали облака ось — эта диагональ', () => {
    const points: Vec3[] = []
    for (let step = -10; step <= 10; step += 1) {
      points.push([step, step, 0.3 * Math.sin(step)])
      points.push([step + 0.2, step - 0.2, -0.3 * Math.cos(step)])
    }
    const axis = widestAxis(points)
    expect(Math.abs(axis[0] * Math.SQRT1_2 + axis[1] * Math.SQRT1_2)).toBeCloseTo(1, 2)
  })

  it('мало точек — ошибка, а не случайная ось', () => {
    expect(() => widestAxis([[0, 0, 0]])).toThrow(RangeError)
  })
})
