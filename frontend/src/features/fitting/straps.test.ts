// Тесты бретелей платья: вид по названию, поиск поверхности лучом и лента на теле — над
// краем платья, через плечо, поверх тела, по одной на каждой стороне.
import { describe, expect, it } from 'vitest'
import { testHumanModel as model } from '../../tests/humanModelFixture'
import type { SizeOption } from '../../types/analysis'
import { fitHuman } from '../avatar/humanFit'
import { humanBodyModel } from '../avatar/humanSections'
import { PART } from '../avatar/humanModel'
import type { MeshData } from '../avatar/loft'
import { outlineRadii } from '../avatar/profile'
import { buildGarment } from './garment'
import { garmentSceneData } from './scene'
import { reachAlongRay, strapSpecFor } from './straps'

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
      size_min_cm: bodyCm + 2,
      size_max_cm: bodyCm + 6,
      excess_cm: 0,
      fit: 'good' as const,
    }
  }),
}

/** Сетки платья с названием title. */
function dressScene(title: string) {
  const parts = buildGarment(body, 'dress', option, '#f1e9c8', 'product', title)
  return garmentSceneData(parts, 'dress', title, body)
}

/** Наибольшая высота вершин сетки. */
function topY(mesh: MeshData): number {
  let top = -Infinity
  for (let index = 1; index < mesh.positions.length; index += 3)
    top = Math.max(top, mesh.positions[index] as number)
  return top
}

/** Средний x вершин сетки. */
function meanX(mesh: MeshData): number {
  let sum = 0
  for (let index = 0; index < mesh.positions.length; index += 3)
    sum += mesh.positions[index] as number
  return sum / (mesh.positions.length / 3)
}

describe('бретели по названию', () => {
  it('у сарафана тонкие бретели, у платья — широкие лямки, у юбки — нет', () => {
    const thin = strapSpecFor('dress', 'Сарафан на бретелях с мелким цветочным принтом')
    const wide = strapSpecFor('dress', 'Трикотажное платье макси в рубчик')
    expect(thin!.widthCm).toBeLessThan(2)
    expect(wide!.widthCm).toBeGreaterThan(thin!.widthCm * 3)
    expect(strapSpecFor('skirt', 'Юбка на бретелях')).toBeNull()
  })
})

describe('reachAlongRay', () => {
  // Облако — сфера радиуса 10 вокруг начала координат.
  const points: number[] = []
  for (let i = 0; i < 60; i += 1)
    for (let j = 0; j < 60; j += 1) {
      const theta = (i / 59) * Math.PI
      const phi = (j / 60) * 2 * Math.PI
      points.push(
        10 * Math.sin(theta) * Math.cos(phi),
        10 * Math.cos(theta),
        10 * Math.sin(theta) * Math.sin(phi),
      )
    }
  const cloud = new Float32Array(points)

  it('находит поверхность вперёд и вверх на расстоянии радиуса', () => {
    expect(reachAlongRay(cloud, [0, 0, 0], 0)).toBeCloseTo(10, 0)
    expect(reachAlongRay(cloud, [0, 0, 0], Math.PI / 2)).toBeCloseTo(10, 0)
  })

  it('вне облака по x точек нет', () => {
    expect(reachAlongRay(cloud, [50, 0, 0], 0)).toBeNull()
  })
})

describe('бретели на теле', () => {
  const scene = dressScene('Сарафан на бретелях')
  const torso = scene.meshes[0] as MeshData

  it('две бретели, по одной с каждой стороны, выше края платья', () => {
    expect(scene.collars).toHaveLength(2)
    const sides = scene.collars.map((mesh) => Math.sign(meanX(mesh))).sort()
    expect(sides).toEqual([-1, 1])
    for (const strap of scene.collars) expect(topY(strap)).toBeGreaterThan(topY(torso) + 3)
  })

  it('бретель лежит поверх тела: ни одна точка не ближе к оси, чем тело под ней', () => {
    const surface = body.surface!
    for (const strap of scene.collars) {
      for (let index = 0; index < strap.positions.length; index += 3) {
        const [x, y, z] = [
          strap.positions[index]!,
          strap.positions[index + 1]!,
          strap.positions[index + 2]!,
        ]
        // Ближайшая по высоте и x вершина туловища не выше бретели над плечом.
        let bodyTop = -Infinity
        for (let vertex = 0; vertex < surface.count; vertex += 1) {
          if (surface.parts[vertex] !== PART.torso) continue
          const vx = surface.positions[vertex * 3]!
          const vz = surface.positions[vertex * 3 + 2]!
          if (Math.abs(vx - x) > 0.5 || Math.abs(vz - z) > 0.5) continue
          bodyTop = Math.max(bodyTop, surface.positions[vertex * 3 + 1]!)
        }
        if (bodyTop > -Infinity) expect(y).toBeGreaterThan(bodyTop - 1)
      }
    }
  })

  it('у юбки бретелей нет', () => {
    const parts = buildGarment(body, 'skirt', option, '#111111', 'product', 'Юбка')
    expect(garmentSceneData(parts, 'skirt', 'Юбка', body).collars).toHaveLength(0)
  })
})

describe('стык клёша с бёдрами', () => {
  it('верхнее кольцо клёша продолжает контур бёдер без уступа', () => {
    const parts = buildGarment(body, 'dress', option, '#f1e9c8', 'product', 'Платье макси')
    const rings = parts[0]!.rings
    const hipsY = body.landmarks.hipsY
    const below = rings.filter((ring) => ring.y < hipsY - 0.01)
    const hem = below.reduce((top, ring) => (ring.y > top.y ? ring : top))
    const hips = rings
      .filter((ring) => ring.y >= hipsY - 0.01)
      .reduce((low, ring) => (ring.y < low.y ? ring : low))
    const hemOutline = outlineRadii(hem, 48)
    const hipsOutline = outlineRadii(hips, 48)
    const gap = Math.max(...hemOutline.map((radius, k) => Math.abs(radius - hipsOutline[k]!)))
    expect(hipsY - hem.y).toBeLessThan(3)
    expect(gap).toBeLessThan(2)
  })
})
