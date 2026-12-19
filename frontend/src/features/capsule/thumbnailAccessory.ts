// Миниатюра обуви и аксессуара для карточек капсулы: та же 3D-модель, что на примерке,
// но без манекена и в ракурсе каталожного фото — туфля сбоку, шапка и сумка вполоборота,
// ремень чуть сверху, чтобы была видна петля. Чистые функции без three.js.
// Фото магазинов не используются (авторское право): картинку рисует наш 3D-код.
import type { MeshData } from '../avatar/loft'
import type { BodyModel } from '../avatar/sections'
import {
  bagKindFor,
  type AccessoryPiece,
  type SceneAccessory,
} from '../fitting/accessories/accessoryKinds'
import { accessoryPieces } from '../fitting/accessories/sceneAccessories'
import { catalogFootwear } from '../fitting/footwear'
import { shoeMeshes } from '../fitting/shoeMesh'
import { meshBounds } from './thumbnailGarment'

/** Поворот для кадра: вокруг вертикали (yaw) и наклон к камере сверху (pitch), рад. */
export interface ThumbnailView {
  yaw: number
  pitch: number
}

/** Сторона, к которой обращена лицевая сторона сумки на манекене (см. bagMesh.ts). */
const SHOULDER_BAG_FACE = Math.PI + 0.55
const BACKPACK_FACE = -Math.PI / 2
/** Немного вполоборота: видна боковая грань. */
const THREE_QUARTER = 0.35

/**
 * Ракурс по категории. Поворот вокруг вертикали переводит направление с углом θ (от +X
 * к +Z) в θ − yaw, поэтому лицевая сторона с углом θ смотрит в камеру (+Z) при
 * yaw = θ − π/2.
 */
export function thumbnailView(
  accessory: Pick<SceneAccessory, 'category' | 'title'>,
): ThumbnailView {
  switch (accessory.category) {
    case 'shoes':
      // Носок вправо, чуть к камере: туфля как на фото сбоку.
      return { yaw: Math.PI / 2 - THREE_QUARTER, pitch: 0.15 }
    case 'hat':
      return { yaw: THREE_QUARTER, pitch: 0.25 }
    case 'belt':
      return { yaw: 0, pitch: 0.45 }
    case 'scarf':
      return { yaw: 0, pitch: 0.2 }
    case 'bag': {
      const face = bagKindFor(accessory.title) === 'backpack' ? BACKPACK_FACE : SHOULDER_BAG_FACE
      return { yaw: face - Math.PI / 2 - THREE_QUARTER, pitch: 0.1 }
    }
  }
}

/** Поворот точки или нормали: сначала вокруг вертикали, затем наклон вокруг оси X. */
function rotate(x: number, y: number, z: number, view: ThumbnailView): [number, number, number] {
  const cosYaw = Math.cos(view.yaw)
  const sinYaw = Math.sin(view.yaw)
  const turnedX = x * cosYaw + z * sinYaw
  const turnedZ = -x * sinYaw + z * cosYaw
  const cosPitch = Math.cos(view.pitch)
  const sinPitch = Math.sin(view.pitch)
  return [turnedX, y * cosPitch - turnedZ * sinPitch, y * sinPitch + turnedZ * cosPitch]
}

/** Поворачивает сетку вокруг точки center: позиции и нормали. */
export function rotateMesh(
  mesh: MeshData,
  view: ThumbnailView,
  center: readonly [number, number, number],
): MeshData {
  const positions = mesh.positions.slice()
  const normals = mesh.normals.slice()
  for (let index = 0; index < positions.length; index += 3) {
    const [x, y, z] = rotate(
      (positions[index] as number) - center[0],
      (positions[index + 1] as number) - center[1],
      (positions[index + 2] as number) - center[2],
      view,
    )
    positions.set([x + center[0], y + center[1], z + center[2]], index)
    normals.set(
      rotate(
        normals[index] as number,
        normals[index + 1] as number,
        normals[index + 2] as number,
        view,
      ),
      index,
    )
  }
  return { ...mesh, positions, normals }
}

/** Детали предмета на теле: обувь — одна туфля по стопе, аксессуары — как на примерке. */
function piecesOnBody(body: BodyModel, accessory: SceneAccessory): AccessoryPiece[] {
  if (accessory.category !== 'shoes') {
    return accessoryPieces({ body, garments: [], outfit: [], hair: [] }, [accessory])
  }
  const spec = catalogFootwear(accessory)
  const [shoe] = shoeMeshes(body, spec)
  if (!shoe) return []
  return [
    ...shoe.upper.map((data) => ({ data, roughness: spec.upperRoughness, metalness: 0 })),
    { data: shoe.sole, roughness: 0.85, metalness: 0 },
  ]
}

/**
 * Детали миниатюры: предмет без манекена, повёрнутый в ракурс каталожного фото вокруг
 * своего центра. Пустой список — предмет нельзя построить на этом теле (например,
 * обувь на процедурной фигуре без стоп).
 */
export function accessoryThumbnailPieces(
  body: BodyModel,
  accessory: SceneAccessory,
): AccessoryPiece[] {
  const pieces = piecesOnBody(body, accessory)
  const bounds = meshBounds(pieces.map((piece) => piece.data))
  if (!bounds) return []
  const center = bounds.min.map((low, axis) => (low + (bounds.max[axis] as number)) / 2) as [
    number,
    number,
    number,
  ]
  const view = thumbnailView(accessory)
  return pieces.map((piece) => ({ ...piece, data: rotateMesh(piece.data, view, center) }))
}
