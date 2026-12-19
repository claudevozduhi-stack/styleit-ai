// Тесты обуви и аксессуаров на манекене: вид по названию, посадка поверх тела и вещей.
import { describe, expect, it } from 'vitest'
import { buildBodyModel } from '../../avatar/sections'
import type { MeshData } from '../../avatar/loft'
import { catalogFootwear, catalogFootwearKind } from '../footwear'
import { buildOutfit, type SceneGarment } from '../layers'
import { sceneFootwear } from '../sceneShoes'
import {
  bagKindFor,
  beltKindFor,
  hatKindFor,
  isAccessoryCategory,
  type SceneAccessory,
} from './accessoryKinds'
import { splitLookPieces } from './lookPieces'
import { accessoryPieces, beltHeight, catalogShoe, wearsHat } from './sceneAccessories'
import { outerRing, radiusAt } from './surface'

const MEASUREMENTS = {
  gender: 'female' as const,
  heightCm: 168,
  weightKg: 58,
  chestCm: 88,
  waistCm: 70,
  hipsCm: 96,
}
const SIZE = { size_label: 'M', size_order: 1, zones: [], score: 0 }

function garment(category: SceneGarment['category'], title: string): SceneGarment {
  return { category, title, colorHex: '#1f3a5f', option: SIZE }
}

function accessory(category: SceneAccessory['category'], title: string): SceneAccessory {
  return { category, title, colorHex: '#4e3326', colorName: 'шоколадный' }
}

/** Наименьшая и наибольшая высота вершин сетки. */
function heightRange(mesh: MeshData): [number, number] {
  let low = Infinity
  let high = -Infinity
  for (let index = 1; index < mesh.positions.length; index += 3) {
    low = Math.min(low, mesh.positions[index] as number)
    high = Math.max(high, mesh.positions[index] as number)
  }
  return [low, high]
}

describe('вид аксессуара по названию', () => {
  it('головные уборы, сумки и ремни Mango', () => {
    expect(hatKindFor('Берет из искусственной кожи')).toBe('beret')
    expect(hatKindFor('Хлопковая бейсболка с козырьком')).toBe('cap')
    expect(hatKindFor('Кепка из хлопкового пике')).toBe('cap')
    expect(hatKindFor('Фланелевая кепка в мелкую «гусиную лапку»')).toBe('flatCap')
    expect(hatKindFor('Шерстяная шапка в рубчик')).toBe('beanie')
    expect(bagKindFor('Прорезиненный рюкзак с клапаном и застежкой')).toBe('backpack')
    expect(bagKindFor('Мини-сумка на плечевом ремне')).toBe('mini')
    expect(bagKindFor('Сумка-боулинг с клапаном')).toBe('bowling')
    expect(bagKindFor('Портфель-тоут со съемной ручкой')).toBe('tote')
    expect(beltKindFor('Металлический ремень-цепочка')).toBe('chain')
    expect(beltKindFor('Плетеный эластичный ремень')).toBe('braided')
    expect(beltKindFor('Тонкий фактурный ремень')).toBe('thin')
  })

  it('обувь из каталога: вид по названию и цвет товара', () => {
    expect(catalogFootwearKind('Кожаные кроссовки с контрастной вставкой')).toBe('sneakers')
    expect(catalogFootwearKind('Комбинированные кожаные кеды')).toBe('sneakers')
    expect(catalogFootwearKind('Балетки из спилка с пряжкой')).toBe('flats')
    expect(catalogFootwearKind('Бархатные босоножки на каблуке')).toBe('sandals')
    expect(catalogFootwearKind('Туфли из кожи с металлическим каблуком')).toBe('pumps')
    expect(catalogFootwearKind('Костюмные туфли из кожи')).toBe('loafers')
    const spec = catalogFootwear({ title: 'Костюмные туфли из кожи', colorHex: '#4e3326' })
    expect(spec.upperHex).toBe('#4e3326')
  })

  it('пара из каталога заменяет нейтральную', () => {
    const shoe = accessory('shoes', 'Кожаные кроссовки')
    expect(sceneFootwear([], 'male', shoe).upperHex).toBe('#4e3326')
    expect(sceneFootwear([garment('dress', 'Платье')], 'female', null).kind).toBe('flats')
  })
})

describe('вещи образа для сцены', () => {
  it('одежда идёт слоями, обувь и аксессуары — отдельно', () => {
    const split = splitLookPieces([
      { category: 'jeans', colorHex: '#1f3a5f', title: 'Джинсы', option: SIZE },
      { category: 'belt', colorHex: '#111111', title: 'Ремень', option: SIZE },
      { category: 'shoes', colorHex: '#ffffff', title: 'Кеды', option: SIZE },
    ])
    expect(split.garments.map((each) => each.category)).toEqual(['jeans'])
    expect(split.accessories.map((each) => each.category)).toEqual(['belt', 'shoes'])
    expect(catalogShoe(split.accessories)?.title).toBe('Кеды')
    expect(wearsHat(split.accessories)).toBe(false)
    expect(isAccessoryCategory('scarf')).toBe(true)
    expect(isAccessoryCategory('dress')).toBe(false)
  })
})

describe('посадка аксессуаров на манекене', () => {
  const body = buildBodyModel(MEASUREMENTS)
  const garments = [garment('jeans', 'Джинсы'), garment('tshirt', 'Футболка')]
  const outfit = buildOutfit(body, garments, 'product')
  const context = { body, garments, outfit, hair: [] }

  it('ремень — у пояса джинсов и снаружи всех вещей', () => {
    const y = beltHeight(context)
    expect(Math.abs(y - body.landmarks.waistY)).toBeLessThan(0.12 * body.heightCm)
    const [band] = accessoryPieces(context, [accessory('belt', 'Ремень с квадратной пряжкой')])
    const inner = outerRing(body, outfit.flat(), y, 0)
    // Каждая вершина полосы на своей высоте не ближе к центру, чем ткань под ней.
    const positions = (band as { data: MeshData }).data.positions
    for (let index = 0; index < positions.length; index += 3 * 17) {
      const x = (positions[index] as number) - inner.centerX
      const z = (positions[index + 2] as number) - inner.centerZ
      const radius = Math.hypot(x, z)
      expect(radius).toBeGreaterThan(radiusAt(inner, Math.atan2(z, x)) - 0.4)
    }
  })

  it('головной убор — на голове, выше плеч и над макушкой', () => {
    const [crown] = accessoryPieces(context, [accessory('hat', 'Шерстяная шапка в рубчик')])
    const [low, high] = heightRange((crown as { data: MeshData }).data)
    expect(low).toBeGreaterThan(body.landmarks.neckTopY)
    expect(high).toBeGreaterThan(body.heightCm)
  })

  it('у бейсболки есть козырёк спереди', () => {
    const pieces = accessoryPieces(context, [accessory('hat', 'Хлопковая бейсболка')])
    expect(pieces).toHaveLength(2)
    const visor = (pieces[1] as { data: MeshData }).data.positions
    let front = -Infinity
    for (let index = 2; index < visor.length; index += 3) {
      front = Math.max(front, visor[index] as number)
    }
    expect(front).toBeGreaterThan(8)
  })

  it('сумка на бедре, ремень доходит до плеча; рюкзак — за спиной', () => {
    const [bagBody, strap] = accessoryPieces(context, [accessory('bag', 'Сумка-боулинг')])
    const [, bagTop] = heightRange((bagBody as { data: MeshData }).data)
    expect(bagTop).toBeLessThan(body.landmarks.waistY + 5)
    const [, strapTop] = heightRange((strap as { data: MeshData }).data)
    expect(strapTop).toBeGreaterThan(body.landmarks.shoulderY)
    const [pack] = accessoryPieces(context, [accessory('bag', 'Прорезиненный рюкзак')])
    const positions = (pack as { data: MeshData }).data.positions
    for (let index = 2; index < positions.length; index += 3) {
      expect(positions[index] as number).toBeLessThan(0)
    }
  })

  it('платок — вокруг шеи, концы на груди', () => {
    const pieces = accessoryPieces(context, [accessory('scarf', 'Атласный платок пейсли')])
    expect(pieces).toHaveLength(4)
    const [low, high] = heightRange((pieces[0] as { data: MeshData }).data)
    expect(low).toBeGreaterThan(body.landmarks.armpitY)
    expect(high).toBeLessThan(body.landmarks.neckTopY + 3)
  })
})
