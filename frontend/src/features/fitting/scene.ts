// Сборка сеток сцены примерочной из модели тела и деталей вещи (без three.js, для тестов).
import { DEFAULT_LOFT, loftMesh, toRing, type MeshData, type Rgb } from '../avatar/loft'
import type { BodyModel, BodySurface } from '../avatar/sections'
import type { Category } from '../../types/catalog'
import { fabricFor } from './fabric'
import type { GarmentPart } from './garment'
import { clearBody, wearOnSurface } from './bodyClearance'
import { bodyOccluders, shadeGarmentMesh } from './occlusion'
import { garmentTrims } from './seams'
import { garmentExtrasFor } from './topDetails'
import { collarKindFor, collarMeshes } from './collars'
import { garmentFacings } from './hemFacing'
import { withCavity } from './inside'
import { quiltFor, quiltMesh } from './quilting'
import { wearDenim } from './denimWear'
import { cutSkirt, skirtCutFor } from './skirtCut'

/** Белые вершины: цвет отделки манекена задаёт материал сцены (см. mannequinFinish.ts). */
const BODY_VERTEX_COLOR: Rgb = [1, 1, 1]

/** Сетки манекена: голова, туловище, ноги и руки с закрытыми и скруглёнными концами. */
export function bodyMeshes(body: BodyModel): MeshData[] {
  const color = BODY_VERTEX_COLOR
  return Object.values(body.parts).map((part) =>
    loftMesh(
      part.sections.map((section) => toRing(section, color)),
      {
        ...DEFAULT_LOFT,
        capBottom: part.capBottom,
        capTop: part.capTop,
        domeBottom: part.domeBottom,
        domeTop: part.domeTop,
      },
    ),
  )
}

/**
 * Промежуточных колец на пролёт у штанин и рукавов: их сечения реже, чем у туловища, а
 * поперечные заломы (шаг около 3 см) на редкой сетке превращаются в ступеньки.
 */
const LIMB_STEPS_PER_SPAN = 8

/** Промежуточных колец у туловища юбки с воланами, плиссе или асимметрией. */
const SKIRT_CUT_STEPS_PER_SPAN = 12

/** Сетки вещи: каждая деталь — открытая «труба» из колец. */
export function garmentMeshes(
  parts: GarmentPart[],
  torsoStepsPerSpan = DEFAULT_LOFT.stepsPerSpan,
): MeshData[] {
  return parts.map((part) =>
    loftMesh(part.rings, {
      ...DEFAULT_LOFT,
      stepsPerSpan: part.kind === 'torso' ? torsoStepsPerSpan : LIMB_STEPS_PER_SPAN,
      capBottom: part.capBottom,
      capTop: part.capTop,
      foldCount: part.foldCount,
      edgeThickness: part.edgeThickness,
      domeBottom: part.domeBottom,
      domeTop: part.domeTop,
    }),
  )
}

/** Вещи с поясом сверху, а не горловиной. */
const BOTTOM_WEAR: ReadonlySet<Category> = new Set(['trousers', 'jeans', 'skirt'])

/** Сетки вещи для сцены: детали ткани и отдельная сетка швов и строчки. */
export interface GarmentSceneData {
  meshes: MeshData[]
  trims: MeshData
  /** Капюшон, воротник или лацканы: та же ткань, отдельные сетки поверх горловины. */
  collars: MeshData[]
  /** Подгибы изнутри у подола, манжет, низа штанин, горловины и пояса (та же ткань). */
  facings: MeshData[]
}

/**
 * Сетки деталей вещи и её швов по категории и названию товара (ткань — по названию).
 * Если передано тело, ткань мягко затеняется под руками, между ног и в складках.
 * under — поверхность, от которой отодвигается ткань (тело с уже надетыми вещами);
 * по умолчанию — само тело.
 */
export function garmentSceneData(
  parts: GarmentPart[],
  category: Category,
  title = '',
  body?: BodyModel,
  under: BodySurface | undefined = body?.surface,
): GarmentSceneData {
  const occluders = body ? bodyOccluders(body) : []
  const surface = under
  const quilt = quiltFor(title)
  const cut = body ? skirtCutFor(category, title) : null
  // Воланам и асимметричному подолу нужны частые кольца у подола.
  const torsoSteps = cut ? SKIRT_CUT_STEPS_PER_SPAN : DEFAULT_LOFT.stepsPerSpan
  const cleared = garmentMeshes(parts, torsoSteps).map((mesh, index) => {
    const part = parts[index] as GarmentPart
    // Ткань отодвигается от тела-скана там, где он выступает между сечениями.
    const fitted = surface ? clearBody(mesh, part.kind, surface) : mesh
    // Стёжка и крой юбки только наружу: ткань не уходит в тело.
    const quilted = quilt ? quiltMesh(fitted, quilt) : fitted
    return cut && body && part.kind === 'torso' ? cutSkirt(quilted, cut, body.landmarks) : quilted
  })
  const shaded = cleared.map((mesh) => shadeGarmentMesh(mesh, occluders))
  // «Варка» джинсов: светлее там, где деним трётся (нужны уровни тела).
  const meshes =
    category === 'jeans' && body ? shaded.map((mesh) => wearDenim(mesh, body.landmarks)) : shaded
  const fabric = fabricFor(category, title)
  const extras = garmentExtrasFor(category, title)
  // Воротник ложится на ткань туловища; затенение дна складок у открытой полосы не нужно.
  const collars = collarMeshes(collarKindFor(category, title), parts, cleared).map((mesh) => ({
    ...shadeGarmentMesh({ ...mesh, layout: undefined }, occluders),
    layout: mesh.layout,
  }))
  return {
    // Доля света изнанки: внутри трубы детали темнее, чем у открытого края.
    meshes: meshes.map((mesh) => withCavity(mesh)),
    trims: garmentTrims(parts, meshes, fabric, BOTTOM_WEAR.has(category), extras),
    collars: collars.map((mesh) => withCavity(mesh, true)),
    facings: garmentFacings(meshes, parts),
  }
}

/** Вещь образа для сцены: её детали после наслоения, категория и название товара. */
export interface OutfitItem {
  parts: GarmentPart[]
  category: Category
  title?: string
}

/**
 * Сетки всего образа снизу вверх по слоям: каждая следующая вещь отодвигается не только
 * от тела, но и от уже надетых, поэтому нижний слой не проступает сквозь верхний.
 */
export function outfitSceneData(body: BodyModel, items: OutfitItem[]): GarmentSceneData[] {
  let under = body.surface
  return items.map((item) => {
    const data = garmentSceneData(item.parts, item.category, item.title, body, under)
    if (under) {
      data.meshes.forEach((mesh, index) => {
        const part = item.parts[index] as GarmentPart
        if (under) under = wearOnSurface(under, mesh, part.kind)
      })
      // Капюшон и воротник тоже под следующим слоем: куртка ложится поверх них.
      data.collars.forEach((mesh) => {
        if (under) under = wearOnSurface(under, mesh, 'torso')
      })
    }
    return data
  })
}
