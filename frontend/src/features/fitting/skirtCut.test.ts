// Тесты кроя юбки: детали по названию, плиссе и воланы только наружу, асимметричный
// подол выше на одной стороне, шлица — открытая полоса сзади.
import { describe, expect, it } from 'vitest'
import { DEFAULT_LOFT, loftMesh, type LoftRing, type MeshData } from '../avatar/loft'
import { NO_FEATURES } from '../avatar/profile'
import type { Landmarks } from '../avatar/sections'
import { garmentFacings } from './hemFacing'
import { cutSkirt, flounceShape, pleatShape, skirtCutFor } from './skirtCut'

/** Юбка-труба радиуса 25 см от y = 50 (подол) до y = 100 (пояс) с подгибом. */
function skirt(): MeshData {
  const ring = (y: number): LoftRing => ({
    y,
    a: 25,
    b: 25,
    centerX: 0,
    centerZ: 0,
    color: [0.5, 0.5, 0.5],
    features: NO_FEATURES,
    foldDepth: 0,
  })
  return loftMesh([ring(50), ring(75), ring(100)], {
    ...DEFAULT_LOFT,
    stepsPerSpan: 20,
    edgeThickness: 0.6,
  })
}

const landmarks = { hipsY: 92, kneeY: 48, crotchY: 80 } as Landmarks

/** Горизонтальный радиус вершины. */
const radius = (mesh: MeshData, vertex: number) =>
  Math.hypot(mesh.positions[vertex * 3] as number, mesh.positions[vertex * 3 + 2] as number)

describe('крой по названию', () => {
  it('узнаёт плиссе, волан, воланы, асимметрию и шлицу у юбок и платьев', () => {
    expect(skirtCutFor('skirt', 'Плиссированная юбка миди')?.pleats).toBe(true)
    expect(skirtCutFor('skirt', 'Короткая юбка-трапеция с воланом')?.flounces).toBe(1)
    expect(skirtCutFor('dress', 'Длинный сарафан с воланами')?.flounces).toBe(2)
    expect(skirtCutFor('dress', 'Платье миди с асимметричным подолом')?.asymmetric).toBe(true)
    expect(skirtCutFor('skirt', 'Прямая юбка до колена со шлицей')?.slit).toBe(true)
  })

  it('гладкая юбка и не юбка — без деталей кроя', () => {
    expect(skirtCutFor('skirt', 'Юбка миди')).toBeNull()
    expect(skirtCutFor('trousers', 'Брюки с воланом')).toBeNull()
  })
})

describe('плиссе и воланы', () => {
  it('у плиссе через столбец гребень наружу, между ними сгиб темнее', () => {
    expect(pleatShape(0, 1).push).toBeGreaterThan(0)
    expect(pleatShape(1, 1).push).toBe(0)
    expect(pleatShape(1, 1).shade).toBeLessThan(1)
  })

  it('волан расклёшен внизу яруса сильнее, чем вверху, и не уходит внутрь', () => {
    const bottom = flounceShape(0, 0.3, 1)
    const top = flounceShape(11, 0.3, 1)
    expect(bottom.push).toBeGreaterThan(top.push)
    expect(top.push).toBeGreaterThan(0)
    expect(flounceShape(20, 0.3, 1).push).toBe(0)
    expect(flounceShape(20, 0.3, 2).push).toBeGreaterThan(0)
  })

  it('плиссе и воланы только выводят ткань наружу; выше бёдер плиссе нет', () => {
    const mesh = skirt()
    const cut = cutSkirt(
      mesh,
      { pleats: true, flounces: 1, asymmetric: false, slit: false },
      landmarks,
    )
    const { rows, columns } = mesh.layout!
    for (let vertex = 0; vertex < rows * columns; vertex += 1)
      expect(radius(cut, vertex)).toBeGreaterThanOrEqual(radius(mesh, vertex) - 1e-3)
    const top = (rows - 1) * columns
    expect(radius(cut, top)).toBeCloseTo(radius(mesh, top), 3)
  })
})

describe('асимметрия и шлица', () => {
  it('подол на высокой стороне выше, чем на противоположной', () => {
    const mesh = skirt()
    const cut = cutSkirt(
      mesh,
      { pleats: false, flounces: 0, asymmetric: true, slit: false },
      landmarks,
    )
    const { columns, firstRow } = mesh.layout!
    const heights = Array.from(
      { length: columns - 1 },
      (_, column) => cut.positions[(firstRow * columns + column) * 3 + 1] as number,
    )
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(12)
    // Пояс не сдвинулся.
    const top = (mesh.layout!.rows - 1) * columns * 3 + 1
    expect(cut.positions[top]).toBeCloseTo(mesh.positions[top] as number, 3)
  })

  it('шлица: сзади убраны треугольники у подола, подгиб изнутри её не закрывает', () => {
    const mesh = skirt()
    const cut = cutSkirt(
      mesh,
      { pleats: false, flounces: 0, asymmetric: false, slit: true },
      landmarks,
    )
    expect(cut.indices.length).toBeLessThan(mesh.indices.length)
    expect(cut.slit).toBeDefined()
    // Разрез — в середине спинки (−Z).
    const { columns, firstRow } = mesh.layout!
    const z = cut.positions[(firstRow * columns + cut.slit!.column) * 3 + 2] as number
    expect(z).toBeLessThan(-20)
    const part = {
      kind: 'torso' as const,
      rings: [],
      capBottom: false,
      capTop: false,
      foldCount: 0,
      edgeThickness: 0.6,
      domeTop: 0,
      domeBottom: 0,
    }
    const [withSlit] = garmentFacings([cut], [part])
    const [plain] = garmentFacings([mesh], [part])
    expect(withSlit!.indices.length).toBeLessThan(plain!.indices.length)
  })
})
