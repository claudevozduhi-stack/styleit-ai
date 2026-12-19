// Сетки причёски для сцены примерочной: те же, что строит avatar/hairMesh.ts, но под
// головным убором без пучка на макушке. Чистые функции без three.js.
import type { FittedHuman } from '../avatar/humanFit'
import type { HumanModel } from '../avatar/humanModel'
import type { HairMeshData } from '../avatar/hairGrid'
import { hairMeshes } from '../avatar/hairMesh'
import type { HairStyle } from '../avatar/hairStyles'

/**
 * Сетки причёски на подогнанном теле. Под головным убором пучка на макушке нет: волосы
 * собраны под шапку (иначе пучок проткнул бы её).
 */
export function sceneHairMeshes(
  model: HumanModel,
  fitted: FittedHuman,
  style: HairStyle,
  obstacles: Float32Array[],
  underHat: boolean,
): HairMeshData[] {
  const meshes = hairMeshes(model, fitted, style, obstacles)
  return underHat && style.kind === 'bun' ? meshes.slice(0, -1) : meshes
}
