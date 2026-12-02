// Витринная стойка манекена: круглое металлическое основание под стопами и штанга,
// которая поднимается за ногой и входит в икру сбоку сзади, как у манекенов в магазине.
// Размеры берутся из сетки тела, поэтому стойка подходит и анатомическому телу, и
// процедурному манекену. Чистые функции без three.js.
import type { MeshData } from '../avatar/loft'

type Vec3 = [number, number, number]

/** Толщина основания (см): тело и вещи поднимаются на неё, чтобы стопы стояли сверху. */
export const STAND_BASE_THICKNESS_CM = 1.2
/** Скос кромки основания (см). */
const BASE_BEVEL_CM = 0.5
/** Запас основания вокруг стоп (см) и наименьший радиус основания (см). */
const BASE_MARGIN_CM = 6
const BASE_MIN_RADIUS_CM = 20
/** Стопы — вершины ниже этой доли роста. */
const FEET_SHARE = 0.03
/** Высота крепления в икру (доля роста) и полоса вершин для поиска сечения икры (см). */
const CALF_SHARE = 0.2
const CALF_BAND_CM = 1.5
/** Насколько штанга стоит за задней поверхностью икры (см). */
const ROD_BEHIND_CM = 5
/** Радиус штанги (см). */
export const STAND_ROD_RADIUS_CM = 0.8

/** Где стоит стойка: центр и радиус основания, низ штанги, колено и точка в икре (см). */
export interface StandLayout {
  baseCenter: Vec3
  baseRadius: number
  /** Низ вертикальной штанги на верхней плоскости основания. */
  rodBottom: Vec3
  /** Колено штанги: верх вертикальной части на высоте икры. */
  rodElbow: Vec3
  /** Конец горизонтального отвода внутри икры. */
  rodEnd: Vec3
}

/** Все вершины сеток, удовлетворяющие условию по координатам. */
function pointsWhere(meshes: MeshData[], keep: (point: Vec3) => boolean): Vec3[] {
  const result: Vec3[] = []
  for (const mesh of meshes) {
    for (let index = 0; index < mesh.positions.length; index += 3) {
      const point: Vec3 = [
        mesh.positions[index] as number,
        mesh.positions[index + 1] as number,
        mesh.positions[index + 2] as number,
      ]
      if (keep(point)) result.push(point)
    }
  }
  return result
}

/** Средняя точка набора. */
function centroid(points: Vec3[]): Vec3 {
  const sum = points.reduce<Vec3>(
    (acc, p) => [acc[0] + p[0], acc[1] + p[1], acc[2] + p[2]],
    [0, 0, 0],
  )
  return [sum[0] / points.length, sum[1] / points.length, sum[2] / points.length]
}

/**
 * Раскладка стойки по сетке тела (см, стопы на y ≈ 0). Штанга идёт к правой ноге
 * манекена (x < 0): вертикально за икрой, затем горизонтально вперёд до её середины.
 */
export function standLayout(meshes: MeshData[], heightCm: number): StandLayout {
  const feet = pointsWhere(meshes, (point) => point[1] < heightCm * FEET_SHARE)
  const calfY = heightCm * CALF_SHARE
  const calf = pointsWhere(
    meshes,
    (point) => point[0] < 0 && Math.abs(point[1] - calfY) < CALF_BAND_CM,
  )
  if (feet.length === 0 || calf.length === 0) {
    throw new RangeError('В сетке тела нет стоп или икры для стойки')
  }
  const feetZ = feet.map((point) => point[2])
  const baseCenter: Vec3 = [0, 0, (Math.min(...feetZ) + Math.max(...feetZ)) / 2]
  const calfCenter = centroid(calf)
  const calfBack = Math.min(...calf.map((point) => point[2]))
  const rodZ = calfBack - ROD_BEHIND_CM
  const rodBottom: Vec3 = [calfCenter[0], STAND_BASE_THICKNESS_CM, rodZ]
  const reach = (point: Vec3) => Math.hypot(point[0] - baseCenter[0], point[2] - baseCenter[2])
  const baseRadius = Math.max(
    BASE_MIN_RADIUS_CM,
    ...feet.map(reach).map((distance) => distance + BASE_MARGIN_CM),
    reach(rodBottom) + BASE_MARGIN_CM,
  )
  return {
    baseCenter,
    baseRadius,
    rodBottom,
    rodElbow: [calfCenter[0], calfCenter[1], rodZ],
    rodEnd: [calfCenter[0], calfCenter[1], calfCenter[2]],
  }
}

/**
 * Профиль основания для тела вращения (пары «радиус, высота», см) от центра низа до центра
 * верха: плоское дно, скошенная кромка снизу и сверху, плоский верх.
 */
export function baseProfile(radius: number): Array<[number, number]> {
  const top = STAND_BASE_THICKNESS_CM
  return [
    [0, 0],
    [radius - BASE_BEVEL_CM, 0],
    [radius, BASE_BEVEL_CM * 0.6],
    [radius, top - BASE_BEVEL_CM * 0.6],
    [radius - BASE_BEVEL_CM, top],
    [0, top],
  ]
}
