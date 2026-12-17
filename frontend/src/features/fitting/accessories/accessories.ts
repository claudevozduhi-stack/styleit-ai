// Аксессуары образа в 3D: головной убор, сумка, платок и ремень поверх надетой одежды.
// Обувь строится отдельно (footwear.ts и shoeMesh.ts), потому что заменяет пару манекена.
// Чистые функции без three.js.
import type { MeshData } from '../../avatar/loft'
import type { BodyModel, BodySurface } from '../../avatar/sections'
import type { AccessoryCategory } from '../../../types/catalog'
import { hexToRgb } from '../colors'
import { bagMeshes } from './bag'
import { beltCenterY, beltMeshes } from './belt'
import { hatMeshes, type HatFrame } from './hat'
import { bagKindFor, beltKindFor, hardwareHexFor, hatKindFor } from './kinds'
import { scarfMeshes } from './scarf'
import { torsoProfile, type TorsoProfile } from './torsoProfile'

/** Аксессуар для сцены: категория, цвет и название товара (по нему выбирается форма). */
export interface SceneAccessory {
  category: Exclude<AccessoryCategory, 'shoes'>
  colorHex: string
  title: string
}

/** Что нужно для построения аксессуаров: тело, поверхность образа, пояс низа, голова и волосы. */
export interface AccessoryContext {
  body: BodyModel
  /** Тело с надетой одеждой (см. wornSurface.ts). */
  surface: BodySurface
  /** Верхний край брюк или юбки образа, см; null — низа нет (платье или только аксессуар). */
  waistbandTopY: number | null
  /** Опора головного убора; null — голова не готова, убор не строится. */
  hatFrame: HatFrame | null
  /** Вершины причёски: убор ложится поверх волос. */
  hair: readonly Float32Array[]
}

/** Сетки одного аксессуара: материал (кожа, ткань, трикотаж) и металлическая фурнитура. */
export interface AccessoryMeshData {
  meshes: MeshData[]
  /** Пряжки и цепочки: металл. */
  hardware: MeshData[]
  /** Шероховатость основного материала: кожа блестит, трикотаж матовый. */
  roughness: number
}

/** Все сетки аксессуаров: для тени на полу и как препятствия для волос. */
export function accessoryCasters(items: readonly AccessoryMeshData[]): MeshData[] {
  return items.flatMap((item) => [...item.meshes, ...item.hardware])
}

/** Шероховатость по названию: кожа и лак гладкие, трикотаж и шерсть матовые. */
export function roughnessFor(category: SceneAccessory['category'], title: string): number {
  if (/лак|атлас|сатин/i.test(title)) return 0.5
  if (/кож/i.test(title)) return 0.42
  if (category === 'hat' && /шерст|кашемир|вяз|рубчик/i.test(title)) return 0.95
  return 0.78
}

/** Профиль туловища от бёдер до шеи: общий для ремня, сумки и платка. */
function profileFor(context: AccessoryContext): TorsoProfile {
  const { hipsY, neckTopY } = context.body.landmarks
  return torsoProfile(context.surface, hipsY - 16, neckTopY + 2)
}

/**
 * Сетки всех аксессуаров образа. Головной убор без опоры головы пропускается: остальные
 * аксессуары строятся по поверхности тела и одежды.
 */
export function accessoryMeshes(
  accessories: readonly SceneAccessory[],
  context: AccessoryContext,
): AccessoryMeshData[] {
  let profile: TorsoProfile | null = null
  const torso = () => (profile ??= profileFor(context))
  return accessories.map((accessory) => {
    const color = hexToRgb(accessory.colorHex)
    const hardware = hexToRgb(hardwareHexFor(accessory.title))
    const roughness = roughnessFor(accessory.category, accessory.title)
    switch (accessory.category) {
      case 'hat':
        return {
          meshes: context.hatFrame
            ? hatMeshes(context.hatFrame, context.hair, hatKindFor(accessory.title), color)
            : [],
          hardware: [],
          roughness,
        }
      case 'bag': {
        const kind = bagKindFor(accessory.title)
        const bag = bagMeshes(
          context.body,
          context.surface,
          torso(),
          kind,
          accessory.title,
          color,
          hardware,
        )
        return { ...bag, roughness }
      }
      case 'scarf':
        return {
          meshes: scarfMeshes(torso(), context.body.landmarks, color),
          hardware: [],
          roughness,
        }
      case 'belt': {
        const kind = beltKindFor(accessory.title)
        const y = beltCenterY(context.waistbandTopY, context.body.landmarks.waistY, kind)
        // Ремень-цепочка — металл целиком, у остальных металлическая только пряжка.
        const belt = beltMeshes(torso(), y, kind, kind === 'chain' ? hardware : color, hardware)
        return kind === 'chain'
          ? { meshes: [], hardware: [belt.strap, belt.buckle], roughness }
          : { meshes: [belt.strap], hardware: [belt.buckle], roughness }
      }
    }
  })
}
