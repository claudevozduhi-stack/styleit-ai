// Голова и аксессуары образа для сцены: сначала аксессуары на туловище (сумка, платок,
// ремень), затем причёска поверх одежды и этих аксессуаров, затем головной убор поверх
// причёски. Чистая функция без three.js.
import { hairFrame } from '../../avatar/hairFrame'
import type { HairMeshData } from '../../avatar/hairGrid'
import { hairMeshes } from '../../avatar/hairMesh'
import type { HairStyle } from '../../avatar/hairStyles'
import type { FittedHuman } from '../../avatar/humanFit'
import type { HumanModel } from '../../avatar/humanModel'
import type { BodyModel } from '../../avatar/sections'
import type { GarmentPart } from '../garment'
import type { SceneGarment } from '../layers'
import type { GarmentSceneData } from '../scene'
import {
  accessoryCasters,
  accessoryMeshes,
  type AccessoryContext,
  type AccessoryMeshData,
  type SceneAccessory,
} from './accessories'
import { procedureHatFrame } from './hat'
import { waistbandTop } from './outfitParts'
import { wornSurface } from './wornSurface'

/** Скан тела и причёска; у процедурной фигуры (пока скан грузится) их нет. */
export interface SceneHead {
  model: HumanModel
  fitted: FittedHuman
  style: HairStyle
}

export interface SceneAccessoriesInput {
  body: BodyModel
  /** Одежда снизу вверх по слоям и её детали после наслоения. */
  garments: readonly SceneGarment[]
  parts: readonly GarmentPart[][]
  data: readonly GarmentSceneData[]
  accessories: readonly SceneAccessory[]
  head: SceneHead | null
}

export interface SceneAccessoriesResult {
  hair: HairMeshData[]
  accessories: AccessoryMeshData[]
}

/** Строит причёску и аксессуары образа так, чтобы они ложились друг на друга без просветов. */
export function buildSceneAccessories(input: SceneAccessoriesInput): SceneAccessoriesResult {
  const { body, garments, parts, data, accessories, head } = input
  const outfit = data.map((item, index) => ({ parts: parts[index] ?? [], data: item }))
  const context: AccessoryContext = {
    body,
    surface: wornSurface(body, outfit),
    waistbandTopY: waistbandTop(garments, parts),
    hatFrame: null,
    hair: [],
  }
  const onTorso = accessoryMeshes(
    accessories.filter((accessory) => accessory.category !== 'hat'),
    context,
  )
  // Пряди ложатся поверх одежды и аксессуаров на туловище (ремешок сумки, платок).
  const obstacles = [
    ...data.flatMap((item) => [...item.meshes, ...item.collars]),
    ...accessoryCasters(onTorso),
  ].map((mesh) => mesh.positions)
  const hair = head ? hairMeshes(head.model, head.fitted, head.style, obstacles) : []
  const hats = accessories.filter((accessory) => accessory.category === 'hat')
  if (hats.length === 0) return { hair, accessories: onTorso }
  const hatFrame = head ? hairFrame(head.model, head.fitted) : procedureHatFrame(body)
  const onHead = accessoryMeshes(hats, {
    ...context,
    hatFrame,
    hair: hair.map((mesh) => mesh.positions),
  })
  return { hair, accessories: [...onTorso, ...onHead] }
}
