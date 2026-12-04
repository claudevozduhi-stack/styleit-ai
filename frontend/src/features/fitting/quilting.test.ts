// Тесты стёжки пуховика и «варки» джинсов: подушки между строчками, ложбины темнее,
// края стянуты; деним светлее на бёдрах, коленях и у паха, но не на боках.
import { describe, expect, it } from 'vitest'
import { DEFAULT_LOFT, loftMesh, type LoftRing, type MeshData } from '../avatar/loft'
import { NO_FEATURES } from '../avatar/profile'
import type { Landmarks } from '../avatar/sections'
import { denimWear, fadedColor, wearDenim, whiskers } from './denimWear'
import { QUILT, puffProfile, quiltFor, quiltMesh } from './quilting'

/** Труба радиуса 20 см от y = 0 до y = 60 с открытыми краями. */
function tube(): MeshData {
  const ring = (y: number): LoftRing => ({
    y,
    a: 20,
    b: 20,
    centerX: 0,
    centerZ: 0,
    color: [0.5, 0.5, 0.5],
    features: NO_FEATURES,
    foldDepth: 0,
  })
  return loftMesh([ring(0), ring(30), ring(60)], { ...DEFAULT_LOFT, stepsPerSpan: 30 })
}

/** Радиус вершины от оси трубы. */
function radius(mesh: MeshData, vertex: number): number {
  return Math.hypot(mesh.positions[vertex * 3] as number, mesh.positions[vertex * 3 + 2] as number)
}

describe('стёжка', () => {
  it('узнаёт пуховик и стёганую куртку по названию, лёгкий — с узкими каналами', () => {
    expect(quiltFor('Стёганый пуховик с капюшоном')).toBe(QUILT.regular)
    expect(quiltFor('Лёгкий стёганый пуховик на кнопках')).toBe(QUILT.light)
    expect(quiltFor('Длинная утеплённая парка с капюшоном')).toBeNull()
    expect(QUILT.light.channelCm).toBeLessThan(QUILT.regular.channelCm)
  })

  it('подушка: ноль на строчке, максимум посередине канала', () => {
    expect(puffProfile(0)).toBeCloseTo(0)
    expect(puffProfile(1)).toBeCloseTo(0)
    expect(puffProfile(0.5)).toBeCloseTo(1)
    expect(puffProfile(2.5)).toBeCloseTo(1)
  })

  it('ткань только надувается наружу, у середины канала выше, чем у строчки', () => {
    const mesh = tube()
    const quilted = quiltMesh(mesh, QUILT.regular)
    const { columns, rows } = mesh.layout!
    const lifts: number[] = []
    for (let row = 0; row < rows; row += 1) {
      const vertex = row * columns
      lifts.push(radius(quilted, vertex) - radius(mesh, vertex))
    }
    expect(Math.min(...lifts)).toBeGreaterThanOrEqual(-1e-4)
    expect(Math.max(...lifts)).toBeGreaterThan(QUILT.regular.puffCm * 0.9)
    // Строчки есть: между подушками ткань почти не поднята.
    const middle = lifts.slice(rows / 4, (rows * 3) / 4)
    expect(Math.min(...middle)).toBeLessThan(QUILT.regular.puffCm * 0.2)
  })

  it('у открытых краёв подушки нет: манжета и подол стянуты', () => {
    const mesh = tube()
    const quilted = quiltMesh(mesh, QUILT.regular)
    const vertex = mesh.layout!.firstRow * mesh.layout!.columns
    expect(radius(quilted, vertex) - radius(mesh, vertex)).toBeLessThan(0.05)
  })

  it('в ложбинах строчек ткань темнее, чем на подушке', () => {
    const quilted = quiltMesh(tube(), QUILT.regular)
    const values = Array.from(quilted.colors)
    expect(Math.min(...values)).toBeLessThan(0.4)
    expect(Math.max(...values)).toBeCloseTo(0.5, 2)
  })
})

describe('«варка» джинсов', () => {
  const landmarks: Landmarks = {
    ankleY: 8,
    kneeY: 48,
    crotchY: 78,
    hipsY: 88,
    waistY: 100,
    chestY: 125,
    armpitY: 130,
    shoulderY: 142,
    neckBaseY: 146,
    neckTopY: 152,
    elbowY: 105,
    wristY: 82,
  }
  const front = [0, 0, 1] as const
  const side = [1, 0, 0] as const
  const back = [0, 0, -1] as const

  it('спереди на бёдрах и коленях светлее, чем сбоку', () => {
    expect(denimWear([10, 62, 8], front, landmarks, 8)).toBeGreaterThan(0.3)
    expect(denimWear([10, 48, 6], front, landmarks, 8)).toBeGreaterThan(0.3)
    expect(denimWear([16, 62, 0], side, landmarks, 8)).toBeLessThan(0.05)
  })

  it('сзади светлее сиденье, а не поясница', () => {
    expect(denimWear([8, 83, -10], back, landmarks, 8)).toBeGreaterThan(
      denimWear([8, 100, -10], back, landmarks, 8),
    )
  })

  it('«усы» — узкие полосы у паха, а не сплошное пятно', () => {
    const along = Array.from({ length: 40 }, (_, step) => whiskers(9, -6 + step * 0.4))
    expect(Math.max(...along)).toBeGreaterThan(0.8)
    expect(Math.min(...along)).toBeLessThan(0.3)
    expect(whiskers(1, 0)).toBe(0)
    expect(whiskers(30, 0)).toBe(0)
  })

  it('потёртый низ штанины светлее ткани над ним', () => {
    expect(denimWear([10, 8, 0], side, landmarks, 8)).toBeGreaterThan(
      denimWear([10, 20, 0], side, landmarks, 8),
    )
  })

  it('выгоревший деним светлее и бледнее, тон сохраняется', () => {
    const indigo = [0.05, 0.1, 0.3] as const
    const faded = fadedColor(indigo)
    faded.forEach((channel, index) => expect(channel).toBeGreaterThan(indigo[index]!))
    expect(faded[2]).toBeGreaterThan(faded[0])
  })

  it('варка меняет только цвета, форма сетки та же', () => {
    const mesh = tube()
    const worn = wearDenim(mesh, { ...landmarks, kneeY: 30, crotchY: 50 })
    expect(worn.positions).toBe(mesh.positions)
    expect(Array.from(worn.colors).some((value, index) => value > mesh.colors[index]!)).toBe(true)
  })
})
