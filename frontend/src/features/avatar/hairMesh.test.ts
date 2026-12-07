// Тесты волос: у каждой причёски своя форма, лицо открыто, длинные пряди лежат за спиной,
// а пряди и хвост — поверх надетой одежды.
import { describe, expect, it } from 'vitest'
import { testHumanModel as model } from '../../tests/humanModelFixture'
import type { Measurements } from '../../types/body'
import { hairFrame } from './hairFrame'
import { hairMeshes } from './hairMesh'
import { fitHuman } from './humanFit'
import { HAIR_STYLES, resolveHairStyle } from './hairStyles'
import type { HairMeshData } from './hairGrid'

const female: Measurements = {
  gender: 'female',
  heightCm: 166,
  weightKg: 58,
  chestCm: 88,
  waistCm: 68,
  hipsCm: 95,
}
const male: Measurements = {
  gender: 'male',
  heightCm: 181,
  weightKg: 79,
  chestCm: 100,
  waistCm: 84,
  hipsCm: 98,
}
const fitted = { female: fitHuman(model, female), male: fitHuman(model, male) }

/** Все вершины волос как тройки (x, y, z). */
function vertices(meshes: HairMeshData[]): Array<[number, number, number]> {
  return meshes.flatMap((mesh) =>
    Array.from({ length: mesh.positions.length / 3 }, (_, index) => [
      mesh.positions[index * 3] as number,
      mesh.positions[index * 3 + 1] as number,
      mesh.positions[index * 3 + 2] as number,
    ]),
  ) as Array<[number, number, number]>
}

describe('волосы на 3D-фигуре', () => {
  it('у лысой причёски волос нет, у остальных — сетки с конечными координатами', () => {
    for (const style of HAIR_STYLES) {
      const meshes = hairMeshes(model, fitted[style.gender], style)
      if (style.kind === 'none') {
        expect(meshes).toHaveLength(0)
        continue
      }
      expect(meshes.length).toBe(style.kind === 'cap' ? 1 : 2)
      for (const mesh of meshes) {
        expect(mesh.indices.length % 3).toBe(0)
        expect(mesh.tangents.length).toBe((mesh.positions.length / 3) * 4)
        expect(mesh.positions.every(Number.isFinite)).toBe(true)
      }
    }
  })

  it('лицо открыто: ниже лба и спереди от глаз волос нет', () => {
    for (const style of HAIR_STYLES.filter((each) => each.kind !== 'none')) {
      const body = fitted[style.gender]
      const frame = hairFrame(model, body)
      for (const [x, y, z] of vertices(hairMeshes(model, body, style))) {
        const onFace = Math.abs(x) < 3 && y < frame.eyeY + 2 && y > frame.eyeY - 8
        if (onFace) expect(z).toBeLessThan(frame.center[2] + 4)
      }
    }
  })

  it('короткие причёски не опускаются ниже затылка, длинные доходят до лопаток за спиной', () => {
    const frame = hairFrame(model, fitted.female)
    const short = vertices(hairMeshes(model, fitted.female, resolveHairStyle('female', 'pixie')))
    expect(Math.min(...short.map((point) => point[1]))).toBeGreaterThan(frame.eyeY - 10)
    const long = vertices(hairMeshes(model, fitted.female, resolveHairStyle('female', 'long')))
    const belowShoulders = long.filter((point) => point[1] < frame.shoulderY - 5)
    expect(belowShoulders.length).toBeGreaterThan(100)
    // Ниже плеч волосы лежат на спине, а не на плечах и не спереди.
    for (const [x, , z] of belowShoulders) {
      expect(z).toBeLessThan(frame.center[2])
      expect(Math.abs(x)).toBeLessThan(15)
    }
  })

  it('пряди и хвост ложатся поверх одежды, а не уходят под неё', () => {
    // «Куртка»: кольцо радиусом 14 см вокруг оси головы на уровнях ниже шеи.
    const frame = hairFrame(model, fitted.female)
    const ring: number[] = []
    for (let y = Math.round(frame.shoulderY - 20); y <= frame.shoulderY + 10; y += 1) {
      for (let k = 0; k < 96; k += 1) {
        const angle = (2 * Math.PI * k) / 96
        ring.push(14 * Math.cos(angle), y, frame.center[2] + 14 * Math.sin(angle))
      }
    }
    const jacket = [Float32Array.from(ring)]
    for (const id of ['long', 'ponytail'] as const) {
      const meshes = hairMeshes(model, fitted.female, resolveHairStyle('female', id), jacket)
      for (const [x, y, z] of vertices(meshes.slice(1))) {
        if (y > frame.shoulderY + 8 || y < frame.shoulderY - 20) continue
        expect(Math.hypot(x, z - frame.center[2])).toBeGreaterThan(13.9)
      }
    }
  })
})
