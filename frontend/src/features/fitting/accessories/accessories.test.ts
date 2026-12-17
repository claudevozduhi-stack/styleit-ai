// Тесты аксессуаров в 3D: вид по названию, разбор образа, ремень, платок, сумки и убор
// ложатся поверх одежды и не уходят внутрь тела.
import { describe, expect, it } from 'vitest'
import type { MeshData } from '../../avatar/loft'
import { buildBodyModel, type BodyModel } from '../../avatar/sections'
import type { SizeOption } from '../../../types/analysis'
import { accessoryCasters, accessoryMeshes, roughnessFor } from './accessories'
import { BELT_WIDTH_CM, beltCenterY } from './belt'
import { hatEdgeY, hatMeshes, polarAtHeight, procedureHatFrame } from './hat'
import { bagKindFor, beltKindFor, hardwareHexFor, hatKindFor } from './kinds'
import { splitOutfit, waistbandTop } from './outfitParts'
import { buildSceneAccessories } from './sceneAccessories'
import { bodySurfaceOf, fillEmpty, sectorOf, torsoProfile } from './torsoProfile'

const SIZE: SizeOption = { size_label: 'M', size_order: 2, zones: [], score: 0 }
const body: BodyModel = buildBodyModel({
  gender: 'female',
  heightCm: 166,
  weightKg: 57,
  chestCm: 90,
  waistCm: 70,
  hipsCm: 96,
})
const surface = bodySurfaceOf(body)
const profile = torsoProfile(surface, body.landmarks.hipsY - 16, body.landmarks.neckTopY + 2)

/** Все вершины сеток подряд. */
function vertices(meshes: MeshData[]): Array<[number, number, number]> {
  return meshes.flatMap((mesh) =>
    Array.from({ length: mesh.positions.length / 3 }, (_, index) => [
      mesh.positions[index * 3] as number,
      mesh.positions[index * 3 + 1] as number,
      mesh.positions[index * 3 + 2] as number,
    ]),
  ) as Array<[number, number, number]>
}

/** Сколько вершин лежит внутри туловища (ближе к оси, чем его профиль). */
function insideTorso(meshes: MeshData[], low: number, high: number): number {
  return vertices(meshes).filter(([x, y, z]) => {
    if (y < low || y > high) return false
    const [centerX, centerZ] = profile.centerAt(y)
    const angle = Math.atan2(z - centerZ, x - centerX)
    return Math.hypot(x - centerX, z - centerZ) < profile.radiusAt(y, angle) - 0.05
  }).length
}

describe('вид аксессуара по названию', () => {
  it('различает бейсболку, берет и шапку', () => {
    expect(hatKindFor('Хлопковая бейсболка с козырьком')).toBe('cap')
    expect(hatKindFor('Фланелевая кепка в мелкую «гусиную лапку»')).toBe('cap')
    expect(hatKindFor('Берет из искусственной кожи')).toBe('beret')
    expect(hatKindFor('Шерстяная шапка в рубчик')).toBe('beanie')
  })

  it('различает сумку через плечо, в руке и рюкзак', () => {
    expect(bagKindFor('Сумка из искусственной кожи на плечевом ремне')).toBe('crossbody')
    expect(bagKindFor('Фактурная сумка-тоут с клапаном')).toBe('tote')
    expect(bagKindFor('Портфель-тоут со съемной ручкой')).toBe('tote')
    expect(bagKindFor('Прорезиненный рюкзак с клапаном и застежкой')).toBe('backpack')
  })

  it('различает ремни, металл фурнитуры и блеск материала', () => {
    expect(beltKindFor('Металлический ремень-цепочка')).toBe('chain')
    expect(beltKindFor('Тонкий фактурный ремень')).toBe('thin')
    expect(beltKindFor('Ремень из 100% бычьей кожи')).toBe('regular')
    expect(hardwareHexFor('Тонкий фактурный ремень', 'золото')).toBe('#c9a227')
    expect(roughnessFor('bag', 'Кожаная сумка')).toBeLessThan(roughnessFor('bag', 'Сумка-тоут'))
    expect(roughnessFor('hat', 'Шерстяная шапка')).toBeGreaterThan(0.9)
  })
})

describe('разбор образа для сцены', () => {
  const piece = (category: Parameters<typeof splitOutfit>[0][number]['category'], title = '') => ({
    category,
    title,
    colorHex: '#111111',
    option: SIZE,
  })

  it('одежда — на манекен, обувь — вместо нейтральной пары, остальное — аксессуары', () => {
    const scene = splitOutfit([
      piece('jeans'),
      piece('tshirt'),
      piece('shoes', 'Кеды'),
      piece('hat'),
      piece('belt'),
    ])
    expect(scene.garments.map((garment) => garment.category)).toEqual(['jeans', 'tshirt'])
    expect(scene.shoe?.title).toBe('Кеды')
    expect(scene.accessories.map((accessory) => accessory.category)).toEqual(['hat', 'belt'])
  })

  it('пояс ремня — верх туловищной детали брюк; без низа — нет пояса', () => {
    const ring = (y: number) => ({ y }) as never
    const parts = [
      [
        { kind: 'torso', rings: [ring(80), ring(101)] },
        { kind: 'leg', rings: [ring(120)] },
      ],
    ]
    expect(
      waistbandTop([{ category: 'jeans', colorHex: '#000000', option: SIZE }], parts as never),
    ).toBe(101)
    expect(
      waistbandTop([{ category: 'dress', colorHex: '#000000', option: SIZE }], parts as never),
    ).toBeNull()
  })
})

describe('профиль туловища', () => {
  it('сектора по углу и заполнение пустых соседями', () => {
    expect(sectorOf(0)).toBe(0)
    expect(sectorOf(-0.01)).toBe(47)
    expect(fillEmpty([2, 0, 0, 4])).toEqual([2, 2 + 2 / 3, 2 + 4 / 3, 4])
  })

  it('у процедурной фигуры профиль талии близок к обхвату', () => {
    const y = body.landmarks.waistY
    const radii = Array.from({ length: 48 }, (_, k) => profile.radiusAt(y, (2 * Math.PI * k) / 48))
    const perimeter = radii.reduce((sum, radius) => sum + (2 * Math.PI * radius) / 48, 0)
    expect(perimeter).toBeGreaterThan(70 * 0.9)
    expect(perimeter).toBeLessThan(70 * 1.2)
  })
})

describe('аксессуары поверх тела', () => {
  const context = { body, surface, waistbandTopY: null, hatFrame: null, hair: [] }

  it('ремень на талии платья лежит снаружи, пряжка спереди', () => {
    const [belt] = accessoryMeshes(
      [{ category: 'belt', colorHex: '#6f4e37', title: 'Ремень' }],
      context,
    )
    const y = beltCenterY(null, body.landmarks.waistY, 'regular')
    expect(y).toBe(body.landmarks.waistY)
    const meshes = [...(belt?.meshes ?? []), ...(belt?.hardware ?? [])]
    expect(insideTorso(meshes, y - BELT_WIDTH_CM.regular, y + BELT_WIDTH_CM.regular)).toBe(0)
    const buckle = vertices(belt?.hardware ?? [])
    expect(Math.min(...buckle.map(([, , z]) => z))).toBeGreaterThan(0)
  })

  it('ремень с брюками — под верхним краем пояса', () => {
    expect(beltCenterY(100, 90, 'regular')).toBeCloseTo(100 - 2.35)
    expect(beltCenterY(100, 90, 'thin')).toBeCloseTo(100 - 2.2)
  })

  it('платок, сумка через плечо и рюкзак не уходят внутрь туловища', () => {
    const { neckBaseY, hipsY } = body.landmarks
    for (const title of [
      'Атласный платок',
      'Сумка на плечевом ремне',
      'Прорезиненный рюкзак',
      'Стеганая сумка с цепочками',
    ]) {
      const category = /платок/i.test(title) ? 'scarf' : 'bag'
      const [data] = accessoryMeshes([{ category, colorHex: '#123456', title }], context)
      const meshes = accessoryCasters(data ? [data] : [])
      expect(meshes.length).toBeGreaterThan(0)
      // Плечи и шею профиль описывает грубо, проверяем ниже них.
      expect(insideTorso(meshes, hipsY - 10, neckBaseY - 6)).toBe(0)
    }
  })

  it('тоут висит у правой руки снаружи бедра', () => {
    const [tote] = accessoryMeshes(
      [{ category: 'bag', colorHex: '#111111', title: 'Сумка-тоут' }],
      context,
    )
    const points = vertices(tote?.meshes ?? [])
    expect(Math.min(...points.map(([x]) => x))).toBeGreaterThan(0)
  })
})

describe('головной убор', () => {
  const frame = procedureHatFrame(body)

  it('нижний край ниже спереди у шапки, чем у бейсболки, и выше сзади, чем спереди', () => {
    const front = Math.PI / 2
    const back = -Math.PI / 2
    expect(hatEdgeY(frame, 'beanie', front)).toBeLessThan(hatEdgeY(frame, 'cap', front))
    expect(hatEdgeY(frame, 'beanie', back)).toBeLessThan(hatEdgeY(frame, 'beanie', front))
    const polar = polarAtHeight(frame, front, hatEdgeY(frame, 'cap', front))
    const y = frame.center[1] + Math.cos(polar) * frame.headRadius(front, polar)
    expect(y).toBeCloseTo(hatEdgeY(frame, 'cap', front), 1)
  })

  it('убор охватывает волосы: вершины снаружи прядей', () => {
    // «Волосы» — сфера на 2 см больше головы над краем убора.
    const hair = new Float32Array(
      Array.from({ length: 400 }, (_, index) => {
        const azimuth = (2 * Math.PI * (index % 40)) / 40
        const polar = 0.05 + (1.2 * Math.floor(index / 40)) / 10
        const radius = frame.headRadius(azimuth, polar) + 2
        return [
          frame.center[0] + Math.sin(polar) * radius * Math.cos(azimuth),
          frame.center[1] + Math.cos(polar) * radius,
          frame.center[2] + Math.sin(polar) * radius * Math.sin(azimuth),
        ]
      }).flat(),
    )
    const [crown] = hatMeshes(frame, [hair], 'beanie', [0.5, 0.5, 0.5])
    const top = vertices(crown ? [crown] : []).reduce((best, point) =>
      point[1] > best[1] ? point : best,
    )
    const hairTop = frame.center[1] + frame.headRadius(0, 0) + 2
    expect(top[1]).toBeGreaterThan(hairTop)
  })

  it('у бейсболки есть козырёк спереди', () => {
    const meshes = hatMeshes(frame, [], 'cap', [0.4, 0.3, 0.2])
    expect(meshes).toHaveLength(2)
    const visor = vertices([meshes[1] as MeshData])
    expect(Math.max(...visor.map(([, , z]) => z))).toBeGreaterThan(frame.center[2] + 10)
  })
})

describe('сцена с аксессуарами', () => {
  it('без скана тела строит убор по процедурной голове, волос нет', () => {
    const result = buildSceneAccessories({
      body,
      garments: [],
      parts: [],
      data: [],
      accessories: [
        { category: 'hat', colorHex: '#808080', title: 'Шерстяная шапка' },
        { category: 'scarf', colorHex: '#1f2a44', title: 'Платок' },
      ],
      head: null,
    })
    expect(result.hair).toEqual([])
    expect(result.accessories).toHaveLength(2)
    expect(result.accessories.every((item) => item.meshes.length > 0)).toBe(true)
  })
})
