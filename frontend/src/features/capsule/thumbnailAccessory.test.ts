// Тесты миниатюр обуви и аксессуаров: ракурс и поворот сетки без искажения формы.
import { describe, expect, it } from 'vitest'
import { buildBodyModel } from '../avatar/sections'
import { accessoryThumbnailPieces, rotateMesh, thumbnailView } from './thumbnailAccessory'
import { STANDARD_FIGURES, meshBounds, thumbnailSubject } from './thumbnailGarment'

describe('миниатюра аксессуара', () => {
  it('предмет миниатюры: одежда по выкройке, аксессуар — своей моделью', () => {
    const base = { color_hex: '#111111', color_name: 'черный', title: 'Ремень' }
    expect(thumbnailSubject({ ...base, category: 'belt' })).toHaveProperty('accessory')
    expect(thumbnailSubject({ ...base, category: 'jeans' })).toHaveProperty('garment')
  })

  it('туфля показывается сбоку, рюкзак — лицевой стороной', () => {
    expect(thumbnailView({ category: 'shoes', title: 'Кеды' }).yaw).toBeGreaterThan(1)
    expect(Math.abs(thumbnailView({ category: 'bag', title: 'Рюкзак' }).yaw)).toBeGreaterThan(2)
  })

  it('поворот сохраняет расстояния и единичные нормали', () => {
    const mesh = {
      positions: new Float32Array([0, 0, 0, 10, 0, 0, 0, 5, 3]),
      normals: new Float32Array([0, 0, 1, 1, 0, 0, 0, 1, 0]),
      colors: new Float32Array(9),
      uvs: new Float32Array(6),
      indices: new Uint32Array([0, 1, 2]),
    }
    const turned = rotateMesh(mesh, { yaw: 0.7, pitch: 0.3 }, [1, 1, 1])
    const length = (data: Float32Array, a: number, b: number) =>
      Math.hypot(
        (data[a * 3] as number) - (data[b * 3] as number),
        (data[a * 3 + 1] as number) - (data[b * 3 + 1] as number),
        (data[a * 3 + 2] as number) - (data[b * 3 + 2] as number),
      )
    expect(length(turned.positions, 0, 1)).toBeCloseTo(10, 4)
    expect(length(turned.positions, 1, 2)).toBeCloseTo(length(mesh.positions, 1, 2), 4)
    const n = turned.normals
    expect(Math.hypot(n[0] as number, n[1] as number, n[2] as number)).toBeCloseTo(1, 5)
  })

  it('ремень и шапка строятся на стандартной фигуре без манекена', () => {
    const body = buildBodyModel(STANDARD_FIGURES.female)
    for (const category of ['belt', 'hat', 'bag', 'scarf'] as const) {
      const pieces = accessoryThumbnailPieces(body, {
        category,
        colorHex: '#4e3326',
        title: 'Тест',
      })
      expect(meshBounds(pieces.map((piece) => piece.data))).not.toBeNull()
    }
    // Обуви нужна стопа скана MakeHuman: у процедурной фигуры её нет.
    expect(
      accessoryThumbnailPieces(body, { category: 'shoes', colorHex: '#ffffff', title: 'Кеды' }),
    ).toEqual([])
  })
})
