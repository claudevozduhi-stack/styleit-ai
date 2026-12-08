// Вещь «не на человеке» для миниатюры: без складок, заломов и провисания ткани и почти
// плоская по глубине, как вещь, разложенная для фото товара. Чистые функции без three.js.
import type { LoftRing, MeshData } from '../avatar/loft'
import type { GarmentPart } from '../fitting/garment'
import type { GarmentSceneData } from '../fitting/scene'

/** Какая доля глубины вещи остаётся: объём тела почти уходит, края ткани не сливаются. */
export const FLAT_DEPTH_SHARE = 0.35

/** Кольцо без складок, заломов, натяжения и провисания: ткань лежит ровно. */
function smoothRing(ring: LoftRing): LoftRing {
  return { ...ring, foldDepth: 0, strain: 0, creases: undefined, sag: undefined }
}

/** Детали вещи без складок и заломов (форма и крой остаются). */
export function smoothParts(parts: GarmentPart[]): GarmentPart[] {
  return parts.map((part) => ({ ...part, rings: part.rings.map(smoothRing) }))
}

/**
 * Сжимает сетку по глубине (ось z) к плоскости centerZ. Нормали пересчитываются как при
 * растяжении поверхности: компонента z делится на коэффициент, затем длина приводится к 1,
 * поэтому свет на плоской вещи ложится верно.
 */
export function pressMesh(mesh: MeshData, centerZ: number, share = FLAT_DEPTH_SHARE): MeshData {
  const positions = mesh.positions.slice()
  const normals = mesh.normals.slice()
  for (let index = 0; index < positions.length; index += 3) {
    positions[index + 2] = centerZ + ((positions[index + 2] as number) - centerZ) * share
    const nx = normals[index] as number
    const ny = normals[index + 1] as number
    const nz = (normals[index + 2] as number) / share
    const length = Math.hypot(nx, ny, nz) || 1
    normals[index] = nx / length
    normals[index + 1] = ny / length
    normals[index + 2] = nz / length
  }
  return { ...mesh, positions, normals }
}

/** Середина вещи по глубине: по всем вершинам основных деталей. */
function depthCenter(meshes: MeshData[]): number {
  let low = Infinity
  let high = -Infinity
  for (const mesh of meshes) {
    for (let index = 2; index < mesh.positions.length; index += 3) {
      const z = mesh.positions[index] as number
      if (z < low) low = z
      if (z > high) high = z
    }
  }
  return low <= high ? (low + high) / 2 : 0
}

/** Все сетки вещи (ткань, швы, воротники, подгибы, подкладка) сжаты по глубине одинаково. */
export function pressFlat(data: GarmentSceneData, share = FLAT_DEPTH_SHARE): GarmentSceneData {
  const centerZ = depthCenter(data.meshes)
  const press = (mesh: MeshData) => pressMesh(mesh, centerZ, share)
  return {
    meshes: data.meshes.map(press),
    trims: press(data.trims),
    collars: data.collars.map(press),
    facings: data.facings.map(press),
    linings: data.linings.map(press),
  }
}
