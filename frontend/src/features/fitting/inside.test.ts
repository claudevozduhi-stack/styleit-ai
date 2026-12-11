// Тесты изнанки: внутри трубы детали темнее вглубь от открытого края, подгиб лежит
// внутри ткани лицом к телу, шейдер получает код изнанки, нормали у края не загибаются.
import { describe, expect, it } from 'vitest'
import { DEFAULT_LOFT, loftMesh, type LoftRing, type MeshData } from '../avatar/loft'
import { NO_FEATURES } from '../avatar/profile'
import type { GarmentPart } from './garment'
import { edgeFacing, facingRows, garmentFacings, hemDepthFor } from './hemFacing'
import {
  INSIDE_DEEP_LIGHT,
  INSIDE_EDGE_LIGHT,
  INSIDE_OPEN_PIECE_LIGHT,
  REVERSE_LOOK,
  insideLight,
  shellCavity,
} from './inside'
import { FOLD_GRAZING_COS, REVERSE_PROGRAM_KEY, patchReverseSide } from './reverseShader'

const THICKNESS = 0.6

/** Кольцо трубы радиуса radius на высоте y. */
function ring(y: number, radius: number): LoftRing {
  return {
    y,
    a: radius,
    b: radius,
    centerX: 0,
    centerZ: 0,
    color: [0.5, 0.5, 0.5],
    features: NO_FEATURES,
    foldDepth: 0,
  }
}

/** Труба от y = 0 до y = 60 с подгибами на обоих открытых краях. */
function tube(radius = 20, capTop = false): MeshData {
  return loftMesh([ring(0, radius), ring(30, radius), ring(60, radius)], {
    ...DEFAULT_LOFT,
    edgeThickness: THICKNESS,
    capTop,
  })
}

/** Расстояние вершины от оси трубы (ось Y). */
function radial(mesh: MeshData, vertex: number): number {
  return Math.hypot(mesh.positions[vertex * 3] as number, mesh.positions[vertex * 3 + 2] as number)
}

describe('свет на изнанке', () => {
  it('у края светлее, вглубь темнее, но не темнее глубины', () => {
    expect(insideLight(0, 20)).toBeCloseTo(INSIDE_EDGE_LIGHT)
    expect(insideLight(10, 20)).toBeLessThan(insideLight(2, 20))
    expect(insideLight(1000, 20)).toBeCloseTo(INSIDE_DEEP_LIGHT)
  })

  it('через широкий край свет проходит глубже, чем через узкий', () => {
    expect(insideLight(10, 40)).toBeGreaterThan(insideLight(10, 6))
  })

  it('лицевая сторона трубы освещена полностью, изнанка темнеет к середине', () => {
    const mesh = tube()
    const layout = mesh.layout!
    const cavity = shellCavity(mesh)
    const middle = Math.round((layout.firstRow + layout.lastRow) / 2) * layout.columns
    const edge = layout.firstRow * layout.columns
    expect(cavity[middle * 2]).toBe(1)
    expect(cavity[middle * 2 + 1]).toBeLessThan(cavity[edge * 2 + 1] as number)
    expect(cavity[edge * 2 + 1]).toBeCloseTo(INSIDE_EDGE_LIGHT)
  })

  it('у закрытого сверху рукава темнее всего под окатом', () => {
    const mesh = tube(6, true)
    const layout = mesh.layout!
    const cavity = shellCavity(mesh)
    const top = layout.lastRow * layout.columns
    const bottom = layout.firstRow * layout.columns
    expect(cavity[top * 2 + 1]).toBeLessThan(cavity[bottom * 2 + 1] as number)
  })

  it('у воротника и капюшона изнанка приглушена ровно', () => {
    const cavity = shellCavity(tube(), true)
    expect(cavity[1]).toBeCloseTo(INSIDE_OPEN_PIECE_LIGHT)
    expect(cavity[cavity.length - 1]).toBeCloseTo(INSIDE_OPEN_PIECE_LIGHT)
  })

  it('изнанка денима и кожи заметно светлее лица, гладкой ткани — почти как лицо', () => {
    expect(REVERSE_LOOK.denim.lift).toBeGreaterThan(REVERSE_LOOK.woven.lift * 5)
    expect(REVERSE_LOOK.leather.lift).toBeGreaterThan(REVERSE_LOOK.knit.lift)
    expect(REVERSE_LOOK.woven.lift).toBeLessThan(0.1)
  })
})

describe('подгиб изнутри', () => {
  it('у края нормали ткани смотрят вбок, а не вниз к сгибу', () => {
    const mesh = tube()
    const layout = mesh.layout!
    const vertex = layout.firstRow * layout.columns
    expect(Math.abs(mesh.normals[vertex * 3 + 1] as number)).toBeLessThan(0.2)
  })

  it('полоса подгиба не уже заданной ширины и не идёт за деталь', () => {
    const mesh = tube()
    const rows = facingRows(mesh, 'bottom', 2.5)
    const columns = mesh.layout!.columns
    const height =
      (mesh.positions[(rows[rows.length - 1] as number) * columns * 3 + 1] as number) -
      (mesh.positions[(rows[0] as number) * columns * 3 + 1] as number)
    expect(height).toBeGreaterThanOrEqual(2.5)
    expect(height).toBeLessThan(30)
    expect(facingRows(mesh, 'top', 2.5).every((row) => row <= mesh.layout!.lastRow)).toBe(true)
  })

  it('подгиб лежит внутри ткани на её толщину, лицом к телу', () => {
    const mesh = tube()
    const facing = edgeFacing(mesh, 'bottom', 2.5, THICKNESS)
    expect(radial(facing, 0)).toBeCloseTo(
      radial(mesh, mesh.layout!.firstRow * mesh.layout!.columns) - THICKNESS,
      1,
    )
    // Нормаль смотрит к оси трубы.
    const [x, , z] = [facing.normals[0], facing.normals[1], facing.normals[2]] as number[]
    expect(
      (x as number) * (facing.positions[0] as number) +
        (z as number) * (facing.positions[2] as number),
    ).toBeLessThan(0)
    // Лицевая сторона треугольника тоже к телу (иначе three.js осветил бы её как изнанку).
    const [a, b, c] = Array.from(facing.indices.slice(0, 3))
    const p = (index: number) =>
      [0, 1, 2].map((axis) => facing.positions[index * 3 + axis] as number)
    const [pa, pb, pc] = [p(a as number), p(b as number), p(c as number)] as number[][]
    const u = [0, 1, 2].map((axis) => (pb![axis] as number) - (pa![axis] as number))
    const v = [0, 1, 2].map((axis) => (pc![axis] as number) - (pa![axis] as number))
    const face = [
      (u[1] as number) * (v[2] as number) - (u[2] as number) * (v[1] as number),
      (u[2] as number) * (v[0] as number) - (u[0] as number) * (v[2] as number),
      (u[0] as number) * (v[1] as number) - (u[1] as number) * (v[0] as number),
    ]
    const normal = [0, 1, 2].map((axis) => facing.normals[(a as number) * 3 + axis] as number)
    expect(
      face.reduce((sum, value, axis) => sum + value * (normal[axis] as number), 0),
    ).toBeGreaterThan(0)
  })

  it('свет на подгибе одинаков с обеих сторон и спадает от края', () => {
    const facing = edgeFacing(tube(), 'bottom', 2.5, THICKNESS)
    const last = facing.cavity!.length - 2
    expect(facing.cavity![0]).toBeCloseTo(facing.cavity![1] as number)
    expect(facing.cavity![last]).toBeLessThanOrEqual(facing.cavity![0] as number)
  })

  it('подгибы есть у подола и горловины, у проймы и шагового шва — нет', () => {
    expect(hemDepthFor('torso', 'bottom')).not.toBeNull()
    expect(hemDepthFor('torso', 'top')).not.toBeNull()
    expect(hemDepthFor('sleeve', 'bottom')).not.toBeNull()
    expect(hemDepthFor('sleeve', 'top')).toBeNull()
    expect(hemDepthFor('leg', 'top')).toBeNull()
    const torso: GarmentPart = {
      kind: 'torso',
      rings: [],
      capBottom: false,
      capTop: false,
      foldCount: 0,
      edgeThickness: THICKNESS,
      domeTop: 0,
      domeBottom: 0,
    }
    expect(garmentFacings([tube()], [torso])).toHaveLength(2)
    expect(garmentFacings([tube()], [{ ...torso, edgeThickness: 0 }])).toHaveLength(0)
  })
})

describe('шейдер изнанки', () => {
  /** Минимальный шейдер с теми включениями, к которым крепится код изнанки. */
  const shader = () => ({
    vertexShader: '#include <common>\n#include <begin_vertex>\n',
    fragmentShader:
      '#include <common>\n#include <color_fragment>\n#include <lights_physical_fragment>\n',
    uniforms: {} as Record<string, { value: unknown }>,
  })

  it('добавляет атрибут света, изнанку по стороне треугольника и uniform ткани', () => {
    const patched = shader()
    patchReverseSide(patched, REVERSE_LOOK.denim)
    expect(patched.vertexShader).toContain('attribute vec2 cavity')
    expect(patched.fragmentShader).toContain('gl_FrontFacing')
    expect(patched.fragmentShader).toContain('material.sheenColor *= sideLight')
    expect(patched.uniforms.reverseLook?.value).toEqual([
      REVERSE_LOOK.denim.lift,
      REVERSE_LOOK.denim.desaturate,
    ])
    expect(REVERSE_PROGRAM_KEY).toMatch(/reverse/)
  })

  it('сообщает об ошибке, если в шейдере three.js нет нужного места', () => {
    expect(() => patchReverseSide({ ...shader(), fragmentShader: '' }, REVERSE_LOOK.knit)).toThrow()
  })

  it('залом на краю силуэта рисуется лицом ткани, а не тёмной изнанкой', () => {
    const patched = shader()
    patchReverseSide(patched, REVERSE_LOOK.knit)
    // Доля залома зависит от угла нормали к взгляду и снимает потемнение и подмес изнанки.
    expect(patched.fragmentShader).toContain('foldShare')
    expect(patched.fragmentShader).toContain(`smoothstep(0.0, ${FOLD_GRAZING_COS.toFixed(2)}`)
    expect(patched.fragmentShader).toContain('mix(vCavity.y, vCavity.x, foldShare)')
    expect(FOLD_GRAZING_COS).toBeGreaterThan(0)
    expect(FOLD_GRAZING_COS).toBeLessThan(0.5)
  })
})
