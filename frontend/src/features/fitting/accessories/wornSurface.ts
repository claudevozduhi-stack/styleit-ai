// Поверхность «тело + весь надетый образ»: аксессуары ложатся поверх одежды.
// Чистая функция без three.js.
import type { BodyModel, BodySurface } from '../../avatar/sections'
import { wearOnSurface } from '../bodyClearance'
import type { GarmentPart } from '../garment'
import type { GarmentSceneData } from '../scene'
import { bodySurfaceOf } from './torsoProfile'

/**
 * Добавляет к поверхности тела вершины всех деталей образа (с номером части тела, которую
 * деталь закрывает) и воротники — как туловище.
 */
export function wornSurface(
  body: BodyModel,
  outfit: ReadonlyArray<{ parts: GarmentPart[]; data: GarmentSceneData }>,
): BodySurface {
  let surface = bodySurfaceOf(body)
  for (const { parts, data } of outfit) {
    data.meshes.forEach((mesh, index) => {
      const part = parts[index]
      if (part) surface = wearOnSurface(surface, mesh, part.kind)
    })
    for (const collar of data.collars) surface = wearOnSurface(surface, collar, 'torso')
  }
  return surface
}
