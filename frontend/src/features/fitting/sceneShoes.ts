// Пара обуви к образу для сцены примерочной: вид и цвет по вещам (footwear.ts), сетки по
// стопам тела (shoeMesh.ts).
import { useMemo } from 'react'
import type { MeshData } from '../avatar/loft'
import type { BodyModel } from '../avatar/sections'
import { footwearFor, type FootwearGarment, type FootwearSpec } from './footwear'
import type { SceneGarment } from './layers'
import { shoeMeshes, type ShoeMeshes } from './shoeMesh'

/** Пара к образу и её сетки; у процедурной фигуры (без скана стоп) сеток нет. */
export interface SceneShoes {
  spec: FootwearSpec
  shoes: ShoeMeshes[]
}

/**
 * Пара обуви к образу: пара из каталога (shoe) или нейтральная под одежду. Пересчитывается
 * только при смене тела, вещей или пары.
 */
export function useSceneShoes(
  body: BodyModel,
  garments: readonly SceneGarment[],
  shoe: FootwearGarment | null,
  gender: 'female' | 'male',
): SceneShoes {
  return useMemo(() => {
    const items: FootwearGarment[] = garments.map((garment) => ({
      category: garment.category,
      title: garment.title ?? '',
      colorHex: garment.colorHex,
    }))
    const spec = footwearFor(shoe ? [...items, shoe] : items, gender)
    return { spec, shoes: shoeMeshes(body, spec) }
  }, [body, garments, shoe, gender])
}

/** Все сетки пары: для тени на полу. */
export function shoeCasters(shoes: SceneShoes): MeshData[] {
  return shoes.shoes.flatMap((shoe) => [...shoe.upper, shoe.sole])
}
