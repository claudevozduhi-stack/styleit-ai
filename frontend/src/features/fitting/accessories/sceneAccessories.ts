// Обувь и аксессуары образа в сцене примерочной: какие детали строить и поверх каких вещей.
// Головной убор — по голове и причёске, ремень — по поясу низа или по талии платья поверх
// вещей под верхней одеждой, платок и сумка — поверх всего образа.
// Чистые функции без three.js; координаты в сантиметрах.
import type { BodyModel } from '../../avatar/sections'
import type { GarmentPart } from '../garment'
import type { SceneGarment } from '../layers'
import type { AccessoryPiece, SceneAccessory } from './accessoryKinds'
import { bagPieces } from './bagMesh'
import { beltPieces } from './beltMesh'
import { hatPieces } from './hatMesh'
import { scarfPieces } from './scarfMesh'

/** Что надето на манекен: модель тела, вещи и детали каждой вещи, вершины причёски. */
export interface AccessoryContext {
  body: BodyModel
  garments: readonly SceneGarment[]
  /** Детали каждой вещи в том же порядке, что garments (см. layers.buildOutfit). */
  outfit: readonly GarmentPart[][]
  /** Вершины сеток причёски, см; пусто — без волос. */
  hair: readonly Float32Array[]
}

/** Ремень ниже верхнего края пояса брюк или юбки на столько сантиметров. */
const BELT_BELOW_WAISTBAND_CM = 2

/** Детали всех вещей, кроме верхней одежды: ремень носят под курткой. */
function underOuterwear(context: AccessoryContext): GarmentPart[] {
  return context.outfit.flatMap((parts, index) =>
    context.garments[index]?.category === 'jacket' ? [] : parts,
  )
}

/**
 * Высота ремня: у брюк, джинсов и юбки — чуть ниже верхнего края пояса (верх туловищной
 * детали низа), у платья и без низа — линия талии тела.
 */
export function beltHeight(context: AccessoryContext): number {
  const bottomIndex = context.garments.findIndex((garment) =>
    ['trousers', 'jeans', 'skirt'].includes(garment.category),
  )
  const torso = context.outfit[bottomIndex]?.find((part) => part.kind === 'torso')
  if (!torso || torso.rings.length === 0) return context.body.landmarks.waistY
  const top = Math.max(...torso.rings.map((ring) => ring.y))
  return top - BELT_BELOW_WAISTBAND_CM
}

/** Детали одного аксессуара; обувь строится отдельно (см. sceneShoes.ts). */
function piecesFor(context: AccessoryContext, accessory: SceneAccessory): AccessoryPiece[] {
  const all = context.outfit.flat()
  switch (accessory.category) {
    case 'hat':
      return hatPieces({ body: context.body, hair: context.hair }, accessory)
    case 'belt':
      return beltPieces(context.body, underOuterwear(context), beltHeight(context), accessory)
    case 'scarf':
      return scarfPieces(context.body, all, accessory)
    case 'bag':
      return bagPieces(context.body, all, accessory)
    case 'shoes':
      return []
  }
}

/** Детали всех аксессуаров образа. */
export function accessoryPieces(
  context: AccessoryContext,
  accessories: readonly SceneAccessory[],
): AccessoryPiece[] {
  return accessories.flatMap((accessory) => piecesFor(context, accessory))
}

/** Обувь из каталога среди аксессуаров образа (первая пара), если она есть. */
export function catalogShoe(accessories: readonly SceneAccessory[]): SceneAccessory | null {
  return accessories.find((accessory) => accessory.category === 'shoes') ?? null
}

/** Есть ли в образе головной убор: под ним причёска без пучка на макушке. */
export function wearsHat(accessories: readonly SceneAccessory[]): boolean {
  return accessories.some((accessory) => accessory.category === 'hat')
}
