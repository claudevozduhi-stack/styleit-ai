// Тесты капюшона и воротников: какой вид у какой вещи, лежат ли детали поверх ткани,
// куда опускается капюшон и смотрит ли лицевая сторона сетки наружу.
import { describe, expect, it } from 'vitest'
import { testHumanModel as model } from '../../tests/humanModelFixture'
import type { SizeOption } from '../../types/analysis'
import type { ClothingCategory as Category } from '../../types/catalog'
import { fitHuman } from '../avatar/humanFit'
import { humanBodyModel } from '../avatar/humanSections'
import type { MeshData } from '../avatar/loft'
import { collarKindFor, collarMeshes } from './collars'
import { centerAt, distanceFromAxis, surfacePoint, torsoRings } from './torsoSurface'
import { buildGarment } from './garment'
import { garmentSceneData } from './scene'

const body = humanBodyModel(
  model,
  fitHuman(model, {
    gender: 'female',
    heightCm: 168,
    weightKg: 60,
    chestCm: 92,
    waistCm: 72,
    hipsCm: 98,
  }),
)

const option: SizeOption = {
  size_label: 'M',
  size_order: 0,
  score: 0,
  zones: (['chest', 'waist', 'hips'] as const).map((zone, index) => {
    const bodyCm = [92, 72, 98][index] as number
    return {
      zone,
      body_cm: bodyCm,
      size_min_cm: bodyCm + 5,
      size_max_cm: bodyCm + 11,
      excess_cm: 0,
      fit: 'good' as const,
    }
  }),
}

/** Сетки вещи: туловище (после отодвигания от тела) и детали у горловины. */
function scene(category: Category, title = '') {
  const parts = buildGarment(body, category, option, '#6b1f2e', 'product', title)
  return garmentSceneData(parts, category, title, body)
}

/** Вершины сетки тройками. */
function vertices(mesh: MeshData): Array<[number, number, number]> {
  return Array.from({ length: mesh.positions.length / 3 }, (_, index) => [
    mesh.positions[index * 3] as number,
    mesh.positions[index * 3 + 1] as number,
    mesh.positions[index * 3 + 2] as number,
  ])
}

describe('вид детали у горловины', () => {
  it('по категории и названию', () => {
    expect(collarKindFor('hoodie', 'Флисовое худи с карманом')).toBe('hood')
    expect(collarKindFor('hoodie', 'Свитшот с круглым вырезом')).toBe('none')
    expect(collarKindFor('hoodie', 'Олимпийка с воротником-стойкой')).toBe('stand')
    expect(collarKindFor('hoodie', 'Свитшот с отложным воротником на молнии')).toBe('shirt')
    expect(collarKindFor('jacket', 'Утеплённая куртка с капюшоном')).toBe('hood')
    expect(collarKindFor('jacket', 'Пиджак прямого кроя')).toBe('lapels')
    expect(collarKindFor('jacket', 'Стёганая куртка')).toBe('stand')
    expect(collarKindFor('shirt', 'Рубашка оверсайз')).toBe('shirt')
    expect(collarKindFor('tshirt', 'Футболка')).toBe('none')
  })

  it('шнурки рисуются только у худи с капюшоном', () => {
    const hooded = scene('hoodie').trims.positions.length
    expect(scene('hoodie', 'Свитшот').trims.positions.length).toBeLessThan(hooded)
    expect(scene('hoodie', 'Олимпийка с воротником-стойкой').trims.positions.length).toBeLessThan(
      hooded,
    )
  })

  it('у футболки и свитшота деталей у горловины нет', () => {
    expect(scene('tshirt').collars).toHaveLength(0)
    expect(scene('hoodie', 'Свитшот').collars).toHaveLength(0)
  })
})

describe('капюшон', () => {
  const data = scene('hoodie')
  const hood = data.collars[0] as MeshData
  const rings = torsoRings(data.meshes[0] as MeshData)
  const top = rings[rings.length - 1]!

  it('сзади опускается на спину ниже, чем на плечах', () => {
    const points = vertices(hood)
    const back = points.filter(([x, , z]) => z < top.center[1] - 5 && Math.abs(x) < 4)
    const sides = points.filter(([x]) => Math.abs(x) > 10)
    const lowest = (list: typeof points) => Math.min(...list.map((point) => point[1]))
    expect(lowest(back)).toBeLessThan(top.y - 12)
    expect(lowest(back)).toBeLessThan(lowest(sides) - 2)
  })

  it('лежит поверх ткани худи, а не внутри неё', () => {
    for (const point of vertices(hood)) {
      const [x, y, z] = point
      if (y > top.y || y < rings[0]!.y) continue
      const [centerX, centerZ] = centerAt(rings, y)
      const surface = surfacePoint(rings, y, Math.atan2(z - centerZ, x - centerX))
      expect(distanceFromAxis(rings, point)).toBeGreaterThanOrEqual(
        // Шов капюшона лежит ровно на горловине, остальное — снаружи.
        distanceFromAxis(rings, surface) - 1e-3,
      )
    }
  })

  it('поднимается над горловиной валиком вокруг шеи', () => {
    const highest = Math.max(...vertices(hood).map((point) => point[1]))
    expect(highest).toBeGreaterThan(top.y + 2)
  })
})

describe('воротники', () => {
  it('у рубашки воротник поднимается по шее и отворачивается вниз', () => {
    const data = scene('shirt')
    const rings = torsoRings(data.meshes[0] as MeshData)
    const top = rings[rings.length - 1]!
    const heights = vertices(data.collars[0] as MeshData).map((point) => point[1])
    expect(Math.max(...heights)).toBeGreaterThan(top.y + 2.5)
    expect(Math.min(...heights)).toBeLessThan(top.y)
  })

  it('у пиджака воротник и два лацкана до первой пуговицы', () => {
    const data = scene('jacket', 'Пиджак')
    expect(data.collars).toHaveLength(3)
    const rings = torsoRings(data.meshes[0] as MeshData)
    const top = rings[rings.length - 1]!
    const lapelBottom = Math.min(...vertices(data.collars[1] as MeshData).map((point) => point[1]))
    expect(lapelBottom).toBeLessThan(top.y - 15)
  })

  it('без туловища деталей нет', () => {
    expect(collarMeshes('hood', [], [])).toHaveLength(0)
  })
})

describe('сетка детали', () => {
  it('лицевая сторона каждого треугольника смотрит туда же, куда нормали', () => {
    for (const mesh of scene('jacket', 'Пиджак').collars) {
      const point = (index: number) => vertices(mesh)[index] as [number, number, number]
      for (let face = 0; face < mesh.indices.length; face += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => mesh.indices[face + k] as number) as [
          number,
          number,
          number,
        ]
        const [pa, pb, pc] = [point(a), point(b), point(c)]
        const u = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]]
        const v = [pc[0] - pa[0], pc[1] - pa[1], pc[2] - pa[2]]
        const normal = [
          u[1]! * v[2]! - u[2]! * v[1]!,
          u[2]! * v[0]! - u[0]! * v[2]!,
          u[0]! * v[1]! - u[1]! * v[0]!,
        ]
        const vertexNormal = [0, 1, 2].map((axis) => mesh.normals[a * 3 + axis] as number)
        const facing = normal.reduce((sum, value, axis) => sum + value * vertexNormal[axis]!, 0)
        expect(facing).toBeGreaterThanOrEqual(0)
      }
    }
  })
})
