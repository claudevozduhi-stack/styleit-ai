// Тесты геометрии из готовых сеток: атрибуты кожи совпадают по размеру с шейдером кожи.
import { renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { MeshData } from '../avatar/loft'
import { useGeometry } from './useGeometry'

/** Один треугольник; skin — по четыре числа на вершину или нет совсем. */
function triangle(skin?: Float32Array): MeshData {
  return {
    positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
    normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
    colors: new Float32Array(9).fill(1),
    uvs: new Float32Array(6),
    indices: new Uint32Array([0, 1, 2]),
    ...(skin ? { skin } : {}),
  }
}

describe('useGeometry', () => {
  it('кожа — четыре числа на вершину (губы, кончики пальцев, выпуклость, бельё)', () => {
    const skin = new Float32Array([0.9, 0, 0.2, -10, 0, 1, 0, 3, 0, 0, 0, -10])
    const { result } = renderHook(() => useGeometry(triangle(skin)))
    const attribute = result.current.getAttribute('skinRegion')
    expect(attribute.itemSize).toBe(4)
    expect(attribute.count).toBe(3)
    expect(attribute.getW(1)).toBe(3)
  })

  it('у вещей кожи нет: нули того же размера', () => {
    const { result } = renderHook(() => useGeometry(triangle()))
    const attribute = result.current.getAttribute('skinRegion')
    expect(attribute.itemSize).toBe(4)
    expect(attribute.count).toBe(3)
    expect(attribute.getX(0)).toBe(0)
  })
})
