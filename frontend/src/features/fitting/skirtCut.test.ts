// Тесты кроя юбки: детали по названию, плиссе и воланы только наружу, асимметричный
// подол выше на одной стороне, шлица — открытая полоса сзади.
import { describe, expect, it } from 'vitest'
import { DEFAULT_LOFT, loftMesh, type LoftRing, type MeshData } from '../avatar/loft'
import { NO_FEATURES } from '../avatar/profile'
import type { Landmarks } from '../avatar/sections'
import { garmentFacings } from './hemFacing'
import { cutSkirt, skirtCutFor } from './skirtCut'
import { flounceShape, gatherShape, pleatShape } from './skirtShapes'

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

const landmarks = { hipsY: 92, kneeY: 48, crotchY: 80, waistY: 96 } as Landmarks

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
    expect(skirtCutFor('dress', 'Платье из марлевки со сборками')?.gathers).toBe(true)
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
      { pleats: true, gathers: false, flounces: 1, asymmetric: false, slit: false },
      landmarks,
    )
    const { rows, columns } = mesh.layout!
    for (let vertex = 0; vertex < rows * columns; vertex += 1)
      expect(radius(cut, vertex)).toBeGreaterThanOrEqual(radius(mesh, vertex) - 1e-3)
    const top = (rows - 1) * columns
    expect(radius(cut, top)).toBeCloseTo(radius(mesh, top), 3)
  })
})

describe('сборки под поясом', () => {
  it('на шве и выше складок нет, сразу под ним — глубокие складки, к подолу мельче', () => {
    expect(gatherShape(0, 0.4)).toEqual({ push: 0, shade: 1 })
    expect(gatherShape(-5, 0.4)).toEqual({ push: 0, shade: 1 })
    const angles = Array.from({ length: 360 }, (_, index) => (index / 360) * 2 * Math.PI)
    const spread = (drop: number) => {
      const pushes = angles.map((angle) => gatherShape(drop, angle).push)
      return Math.max(...pushes) - Math.min(...pushes)
    }
    expect(spread(5)).toBeGreaterThan(0.9)
    expect(spread(45)).toBeLessThan(spread(5))
    expect(spread(45)).toBeGreaterThan(0.3)
    // Дно складки темнее гребня.
    const shades = angles.map((angle) => gatherShape(5, angle).shade)
    expect(Math.min(...shades)).toBeLessThan(0.75)
    expect(Math.max(...shades)).toBeCloseTo(1, 2)
  })

  it('окружность замыкается: форма при угле −π и π одна и та же', () => {
    expect(gatherShape(10, -Math.PI).push).toBeCloseTo(gatherShape(10, Math.PI).push, 6)
  })

  it('сборки только выводят ткань наружу и только ниже талии', () => {
    const mesh = skirt()
    const cut = cutSkirt(
      mesh,
      { pleats: false, gathers: true, flounces: 0, asymmetric: false, slit: false },
      landmarks,
    )
    const { rows, columns } = mesh.layout!
    let moved = 0
    for (let vertex = 0; vertex < rows * columns; vertex += 1) {
      const y = mesh.positions[vertex * 3 + 1] as number
      expect(radius(cut, vertex)).toBeGreaterThanOrEqual(radius(mesh, vertex) - 1e-3)
      if (y >= landmarks.waistY) expect(radius(cut, vertex)).toBeCloseTo(radius(mesh, vertex), 3)
      else if (radius(cut, vertex) > radius(mesh, vertex) + 0.5) moved += 1
    }
    expect(moved).toBeGreaterThan(columns)
  })
})

describe('асимметрия и шлица', () => {
  it('подол на высокой стороне выше, чем на противоположной', () => {
    const mesh = skirt()
    const cut = cutSkirt(
      mesh,
      { pleats: false, gathers: false, flounces: 0, asymmetric: true, slit: false },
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
      { pleats: false, gathers: false, flounces: 0, asymmetric: false, slit: true },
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
