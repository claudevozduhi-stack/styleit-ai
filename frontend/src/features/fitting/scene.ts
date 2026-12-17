// Сборка сеток сцены примерочной из модели тела и деталей вещи (без three.js, для тестов).
import { DEFAULT_LOFT, loftMesh, toRing, type MeshData, type Rgb } from '../avatar/loft'
import type { BodyModel, BodySurface } from '../avatar/sections'
import type { ClothingCategory as Category } from '../../types/catalog'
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
import { cutSkirt, skirtCutFor, type SkirtCut } from './skirtCut'
import { dressStraps, strapSpecFor } from './straps'
import { handClouds, yieldToHands } from './handRoom'
import { hangBelowHips } from './skirtHang'
import { coverTorsoEdge } from './legJoin'
import { garmentLengthFor } from './garmentLength'
import { cutNeckline, necklineFor, type NecklineCut } from './neckline'
import { pocketSpecFor, puffPockets, type PocketSpec } from './pocket'
import { ELASTIC_CUFF, ELASTIC_WAIST, gatherAtEdge } from './elasticGathers'
import { titleDetailsFor, type TitleDetails } from './titleDetails'
import { liningMesh } from './lining'
import { pinchCrotchSeam } from './crotchSeam'
import { finishFor } from './fabricFinish'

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

/** Частота сетки туловищной детали: кольца на пролёт и вершины по окружности. */
export interface TorsoDetail {
  stepsPerSpan: number
  radialSegments: number
}

/** Обычная сетка туловища. */
const PLAIN_TORSO: TorsoDetail = {
  stepsPerSpan: DEFAULT_LOFT.stepsPerSpan,
  radialSegments: DEFAULT_LOFT.radialSegments,
}

/**
 * Сетка туловища юбки с воланами, плиссе, асимметрией или сборками: частые кольца у
 * подола, а по окружности вдвое больше вершин — мелкие складки сборок иначе ложатся на
 * сетку ступеньками.
 */
const SKIRT_CUT_TORSO: TorsoDetail = {
  stepsPerSpan: 12,
  radialSegments: DEFAULT_LOFT.radialSegments * 2,
}

/**
 * Сетка туловища худи с карманами внизу переда: края карманов ровные, по окружности
 * вдвое больше вершин, колец немного больше обычного.
 */
const POCKET_TORSO: TorsoDetail = {
  stepsPerSpan: 6,
  radialSegments: DEFAULT_LOFT.radialSegments * 2,
}

/**
 * Сетка облегающего туловища рубашки или брюк с нагрудными карманами или поясом на
 * резинке: колец больше, а вершин по окружности обычное число — на облегающей вещи
 * частая окружность даёт просветы тела между сечениями.
 */
const FITTED_DETAIL_TORSO: TorsoDetail = {
  stepsPerSpan: 6,
  radialSegments: DEFAULT_LOFT.radialSegments,
}

/** Сетки вещи: каждая деталь — открытая «труба» из колец. */
export function garmentMeshes(parts: GarmentPart[], torso: TorsoDetail = PLAIN_TORSO): MeshData[] {
  return parts.map((part) =>
    loftMesh(part.rings, {
      ...DEFAULT_LOFT,
      stepsPerSpan: part.kind === 'torso' ? torso.stepsPerSpan : LIMB_STEPS_PER_SPAN,
      radialSegments: part.kind === 'torso' ? torso.radialSegments : DEFAULT_LOFT.radialSegments,
      capBottom: part.capBottom,
      capTop: part.capTop,
      foldCount: part.foldCount,
      edgeThickness: part.edgeThickness,
      domeBottom: part.domeBottom,
      domeTop: part.domeTop,
    }),
  )
}

/** Есть ли у вещи свободный подол ниже бёдер: юбка, платье, длинная куртка. */
function hangsFromHips(category: Category, title: string): boolean {
  if (category === 'skirt' || category === 'dress') return true
  return category === 'jacket' && garmentLengthFor(category, title) === 'long'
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
  /** Непрозрачная подкладка под прозрачной тканью (тюль), без рисунка. */
  linings: MeshData[]
}

/** Что меняет форму деталей вещи после отодвигания от тела. */
interface PartShaping {
  cut: SkirtCut | null
  pockets: PocketSpec | null
  details: TitleDetails
  body: BodyModel | undefined
  /** V-образный или открытый круглый вырез горловины; null — горловина фасона. */
  neckline: NecklineCut | null
}

/**
 * Форма детали по названию: на туловище — карманы, сборки под резинкой пояса или крой
 * юбки; на штанинах — сборки над манжетами.
 */
function shapePart(mesh: MeshData, part: GarmentPart, shaping: PartShaping): MeshData {
  const { cut, pockets, details, body, neckline } = shaping
  if (part.kind === 'leg') return details.cuffedLegs ? gatherAtEdge(mesh, ELASTIC_CUFF) : mesh
  if (part.kind !== 'torso') return mesh
  const pocketed = pockets ? puffPockets(mesh, pockets) : mesh
  const gathered = details.elasticWaist ? gatherAtEdge(pocketed, ELASTIC_WAIST) : pocketed
  const skirted = cut && body ? cutSkirt(gathered, cut, body.landmarks) : gathered
  return neckline ? cutNeckline(skirted, neckline) : skirted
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
  const details = titleDetailsFor(category, title)
  const neckline = necklineFor(category, title)
  const hangY = body && hangsFromHips(category, title) ? body.landmarks.hipsY : null
  const pockets = pocketSpecFor(details.pocket)
  // Кисти тела (не рукава прежних слоёв): у них ткань вминается.
  const hands = body?.surface ? handClouds(body.surface, body.heightCm) : []
  // Карманам и сборкам на поясе нужна частая сетка туловища по окружности.
  const torso =
    pockets?.edge === 'bottom'
      ? POCKET_TORSO
      : pockets || details.elasticWaist
        ? FITTED_DETAIL_TORSO
        : cut
          ? SKIRT_CUT_TORSO
          : PLAIN_TORSO
  const cleared = garmentMeshes(parts, torso).map((mesh, index) => {
    const part = parts[index] as GarmentPart
    // У брюк купол низа — гребень шагового шва, а не «мешочек» между ног.
    const seamed = part.kind === 'torso' && part.capBottom ? pinchCrotchSeam(mesh) : mesh
    // Ткань отодвигается от тела-скана там, где он выступает между сечениями.
    const unshaped = surface ? clearBody(seamed, part.kind, surface) : seamed
    // Подол висит от бёдер, а не облепляет выпуклости тела под ними.
    const fitted =
      hangY !== null && part.kind === 'torso' ? hangBelowHips(unshaped, hangY) : unshaped
    // Стёжка, крой юбки, карманы и сборки только наружу: ткань не уходит в тело.
    const quilted = quilt ? quiltMesh(fitted, quilt) : fitted
    const shaped = shapePart(quilted, part, { cut, pockets, details, body, neckline })
    // Кисть касается бедра: широкая ткань у неё вминается, пальцы не уходят в ткань. Вмятина
    // не глубже нижних слоёв: после неё ткань снова отодвигается от тела и надетых вещей.
    if (part.kind === 'sleeve') return shaped
    const dented = yieldToHands(shaped, hands)
    return surface && dented !== shaped ? clearBody(dented, part.kind, surface) : dented
  })
  // Край туловищной части брюк уходит под верх штанин: без уступа на бёдрах.
  const torsoMesh = cleared[parts.findIndex((part) => part.kind === 'torso')]
  const joined = cleared.map((mesh, index) =>
    (parts[index] as GarmentPart).kind === 'leg' && torsoMesh
      ? coverTorsoEdge(mesh, torsoMesh)
      : mesh,
  )
  const shaded = joined.map((mesh) => shadeGarmentMesh(mesh, occluders))
  // «Варка» джинсов: светлее там, где деним трётся (нужны уровни тела).
  const meshes =
    category === 'jeans' && body ? shaded.map((mesh) => wearDenim(mesh, body.landmarks)) : shaded
  const fabric = fabricFor(category, title)
  const extras = garmentExtrasFor(category, title)
  // Воротник ложится на ткань туловища; затенение дна складок у открытой полосы не нужно.
  const neckDetails = [
    ...collarMeshes(collarKindFor(category, title), parts, cleared),
    ...dressStraps(parts, cleared, strapSpecFor(category, title), body, surface),
  ]
  const collars = neckDetails.map((mesh) => ({
    ...shadeGarmentMesh({ ...mesh, layout: undefined }, occluders),
    layout: mesh.layout,
  }))
  return {
    // Доля света изнанки: внутри трубы детали темнее, чем у открытого края.
    meshes: meshes.map((mesh) => withCavity(mesh)),
    trims: garmentTrims(parts, meshes, fabric, BOTTOM_WEAR.has(category), extras),
    collars: collars.map((mesh) => withCavity(mesh, true)),
    facings: garmentFacings(meshes, parts),
    linings: finishFor(title).sheerOpacity === null ? [] : garmentLinings(meshes, parts),
  }
}

/** Подкладки туловищных деталей юбки или платья. */
function garmentLinings(meshes: MeshData[], parts: GarmentPart[]): MeshData[] {
  return meshes.flatMap((mesh, index) => {
    if ((parts[index] as GarmentPart).kind !== 'torso') return []
    const lining = liningMesh(mesh)
    return lining ? [lining] : []
  })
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
