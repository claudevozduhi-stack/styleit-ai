// Пара обуви к образу для сцены примерочной: пара из каталога, если она есть в образе,
// иначе вид и цвет по вещам (footwear.ts); сетки по стопам тела (shoeMesh.ts).
import { useMemo } from 'react'
import type { MeshData } from '../avatar/loft'
import type { BodyModel } from '../avatar/sections'
import type { SceneAccessory } from './accessories/accessoryKinds'
import { catalogFootwear, footwearFor, type FootwearSpec } from './footwear'
import type { SceneGarment } from './layers'
import { shoeMeshes, type ShoeMeshes } from './shoeMesh'

/** Пара к образу и её сетки; у процедурной фигуры (без скана стоп) сеток нет. */
export interface SceneShoes {
  spec: FootwearSpec
  shoes: ShoeMeshes[]
}

/** Пара к образу: обувь из каталога или нейтральная пара под вещи. */
export function sceneFootwear(
  garments: readonly SceneGarment[],
  gender: 'female' | 'male',
  shoe: SceneAccessory | null,
): FootwearSpec {
  if (shoe) return catalogFootwear(shoe)
  return footwearFor(
    garments.map((garment) => ({
      category: garment.category,
      title: garment.title ?? '',
      colorHex: garment.colorHex,
    })),
    gender,
  )
}

/** Пара обуви к образу: пересчитывается только при смене тела, вещей или обуви. */
export function useSceneShoes(
  body: BodyModel,
  garments: readonly SceneGarment[],
  gender: 'female' | 'male',
  shoe: SceneAccessory | null = null,
): SceneShoes {
  return useMemo(() => {
    const spec = sceneFootwear(garments, gender, shoe)
    return { spec, shoes: shoeMeshes(body, spec) }
  }, [body, garments, gender, shoe])
}

/** Все сетки пары: для тени на полу. */
export function shoeCasters(shoes: SceneShoes): MeshData[] {
  return shoes.shoes.flatMap((shoe) => [...shoe.upper, shoe.sole])
}
