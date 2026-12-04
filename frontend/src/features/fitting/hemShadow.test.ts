// Тесты тени под краями одежды: под подолом темнее, снаружи вещи и выше неё — нет,
// нижний слой темнеет под краем верхнего, но не под своими краями.
import { describe, expect, it } from 'vitest'
import { DEFAULT_LOFT, loftMesh, type LoftRing, type MeshData } from '../avatar/loft'
import { NO_FEATURES } from '../avatar/profile'
import {
  bottomOpening,
  openingShadow,
  shadeOutfitUnderHems,
  shadeUnderOpenings,
  type Opening,
} from './hemShadow'
import type { GarmentSceneData } from './scene'

/** Труба-«юбка» радиуса radius от y = bottom до y = top с открытыми краями. */
function tube(radius: number, bottom: number, top: number): MeshData {
  const ring = (y: number): LoftRing => ({
    y,
    a: radius,
    b: radius,
    centerX: 0,
    centerZ: 0,
    color: [1, 1, 1],
    features: NO_FEATURES,
    foldDepth: 0,
  })
  return loftMesh([ring(bottom), ring((bottom + top) / 2), ring(top)], DEFAULT_LOFT)
}

/** Сетка из одной точки с нормалью: удобно смотреть, как её затеняет край. */
function point(position: [number, number, number], normal: [number, number, number]): MeshData {
  return {
    positions: Float32Array.from(position),
    normals: Float32Array.from(normal),
    colors: Float32Array.from([1, 1, 1]),
    uvs: new Float32Array(2),
    indices: new Uint32Array(0),
  }
}

const skirt: Opening = { center: [0, 50, 0], axis: [0, 1, 0], radius: 20 }
const side: [number, number, number] = [1, 0, 0]

describe('край детали', () => {
  it('у открытого подола край внизу, ось смотрит вверх, радиус как у трубы', () => {
    const opening = bottomOpening(tube(20, 50, 90))
    expect(opening).not.toBeNull()
    expect(opening!.center[1]).toBeCloseTo(50, 0)
    expect(opening!.axis[1]).toBeGreaterThan(0.99)
    expect(opening!.radius).toBeGreaterThan(18)
    expect(opening!.radius).toBeLessThan(22)
  })

  it('у закрытого низа края нет', () => {
    const ring = {
      y: 50,
      a: 20,
      b: 20,
      centerX: 0,
      centerZ: 0,
      color: [1, 1, 1] as const,
      features: NO_FEATURES,
      foldDepth: 0,
    }
    const mesh = loftMesh([ring, { ...ring, y: 90 }], { ...DEFAULT_LOFT, capBottom: true })
    expect(bottomOpening(mesh)).toBeNull()
  })
})

describe('тень под краем', () => {
  it('под подолом темнее, чем ниже, и тень сходит на нет вдали', () => {
    const near = openingShadow([10, 45, 0], side, skirt)
    const far = openingShadow([10, 10, 0], side, skirt)
    expect(near).toBeGreaterThan(0.4)
    expect(far).toBeLessThan(near)
    expect(far).toBeLessThan(0.05)
  })

  it('снаружи вещи (дальше края от оси) тени нет', () => {
    expect(openingShadow([35, 45, 0], side, skirt)).toBe(0)
  })

  it('выше вещи (голова над худи) тени нет', () => {
    expect(openingShadow([0, 90, 0], side, skirt)).toBe(0)
  })

  it('поверхность, обращённая к подолу, темнее обращённой вниз', () => {
    const up = openingShadow([10, 40, 0], [0, 1, 0], skirt)
    const down = openingShadow([10, 40, 0], [0, -1, 0], skirt)
    expect(up).toBeGreaterThan(down)
  })

  it('затенение умножает цвет и не делает его чёрным', () => {
    const shaded = shadeUnderOpenings(point([5, 49, 0], side), [skirt])
    expect(shaded.colors[0]).toBeLessThan(0.8)
    expect(shaded.colors[0]).toBeGreaterThanOrEqual(0.5)
  })
})

describe('образ слоями', () => {
  const legs = point([5, 45, 0], side)
  const top: GarmentSceneData = {
    meshes: [tube(20, 50, 90)],
    trims: point([0, 0, 0], side),
    collars: [],
    facings: [],
    linings: [],
  }
  const trousers: GarmentSceneData = {
    meshes: [legs],
    trims: point([5, 45, 0], side),
    collars: [],
    facings: [],
    linings: [],
  }

  it('тело темнеет под краями вещей, нижний слой — под краем верхнего', () => {
    const result = shadeOutfitUnderHems([point([5, 45, 0], side)], [trousers, top])
    expect(result.bodyData[0]!.colors[0]).toBeLessThan(1)
    expect(result.garments[0]!.meshes[0]!.colors[0]).toBeLessThan(1)
    expect(result.garments[0]!.trims.colors[0]).toBeLessThan(1)
  })

  it('верхний слой своими краями не затеняется', () => {
    const result = shadeOutfitUnderHems([], [trousers, top])
    expect(result.garments[1]).toBe(top)
  })
})
