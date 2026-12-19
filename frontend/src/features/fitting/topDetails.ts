// Детали вещи, нарисованные кодом по поверхности: планка и пуговицы рубашки, кокетка,
// манжеты; карманы (кенгуру, по бокам от молнии, нагрудные с клапанами), резинка и
// шнурки худи; застёжки (closureDetails.ts); лампасы, резинка в поясе и манжеты брюк
// (sideDetails.ts). Что рисовать, узнаётся по категории и названию (titleDetails.ts).
// Формы общие, без узнаваемого дизайна марок.
import type { MeshData } from '../avatar/loft'
import type { Category } from '../../types/catalog'
import type { GarmentPart } from './garment'
import { ZIP_METAL, addClosure } from './closureDetails'
import { addDenimJacketDetails } from './denimJacket'
import { addBelt, isBelted } from './belt'
import { addCargoPocket, isCargo } from './cargo'
import { collarKindFor } from './collars'
import { addJeansDetails } from './jeansDetails'
import { curve, patternCanvas, patternPath } from './patternCanvas'
import { insetOutline, pocketSpecFor, type PocketSpec } from './pocket'
import { SEAM_LINE, addLine, stitchLine, type TrimBuffer } from './seams'
import { addSideDetails } from './sideDetails'
import { isDenimJacket, titleDetailsFor, type TitleDetails } from './titleDetails'
import { across, addCuff, addRib, colorAt, frontLength, tint, vertical } from './trimHelpers'
import { addButton, addCord } from './trimShapes'

/** Дополнительные детали вещи: рисуются для каждой части вместе со швами. */
export type GarmentExtras = (buffer: TrimBuffer, part: GarmentPart, mesh: MeshData) => void

/** Рубашка: планка с пуговицами, стойка воротника, кокетка на спинке. */
function addShirtFront(buffer: TrimBuffer, mesh: MeshData): void {
  if (!mesh.layout) return
  const canvas = patternCanvas(mesh, mesh.layout, 'top')
  const length = frontLength(canvas)
  for (const side of [-1, 1]) {
    addLine(
      buffer,
      patternPath(canvas, canvas.front, vertical(side * 1.75, 0.3, length - 0.4)),
      SEAM_LINE,
    )
    addLine(
      buffer,
      patternPath(canvas, canvas.front, vertical(side * 1.45, 0.3, length - 0.4)),
      stitchLine(false),
    )
  }
  // Пуговицы: первая у воротника, дальше через 9 см до низа.
  for (let distance = 2; distance < length - 5; distance += distance === 2 ? 6 : 9) {
    const [point] = patternPath(canvas, canvas.front, vertical(0, distance, distance))
    if (point)
      addButton(buffer, point, 0.55, tint(point.color, point.color[0] < 0.5 ? 0.45 : -0.12))
  }
  // Стойка воротника и кокетка спинки.
  addLine(buffer, patternPath(canvas, canvas.front, across(canvas, 3.2)), SEAM_LINE)
  addLine(buffer, patternPath(canvas, canvas.back, across(canvas, 3.2)), SEAM_LINE)
  addLine(buffer, patternPath(canvas, canvas.back, across(canvas, 12)), SEAM_LINE)
  addLine(buffer, patternPath(canvas, canvas.back, across(canvas, 12.5)), stitchLine(false))
}

/**
 * Накладные карманы по контурам spec: край кармана (шов) и отстрочка внутри. Над входом
 * кармана с клапаном — клапан: шов, строчка и пуговица на острие.
 */
function addPocketLines(buffer: TrimBuffer, mesh: MeshData, spec: PocketSpec, denim = false): void {
  if (!mesh.layout) return
  const canvas = patternCanvas(mesh, mesh.layout, spec.edge)
  for (const outline of spec.outlines) {
    addLine(buffer, patternPath(canvas, canvas.front, outline.points, true), SEAM_LINE)
    const stitched = insetOutline(outline.points, 0.5)
    addLine(buffer, patternPath(canvas, canvas.front, stitched, true), stitchLine(denim))
    if (spec.flaps) addFlap(buffer, mesh, outline.points, denim)
  }
}

/** Клапан над верхом кармана: острый низ, строчка и пуговица на острие. */
function addFlap(
  buffer: TrimBuffer,
  mesh: MeshData,
  points: PocketSpec['outlines'][0]['points'],
  denim: boolean,
) {
  if (!mesh.layout) return
  const canvas = patternCanvas(mesh, mesh.layout, 'top')
  // Верх кармана — по крайним точкам контура: у зеркального кармана порядок точек другой.
  const top = Math.min(...points.map((point) => point[1]))
  const left = [Math.min(...points.map((point) => point[0])), top] as const
  const right = [Math.max(...points.map((point) => point[0])), top] as const
  const middle = (left[0] + right[0]) / 2
  const flap = (inset: number) =>
    [
      [left[0] - 0.3 + inset, left[1] - 0.6 + inset],
      [right[0] + 0.3 - inset, right[1] - 0.6 + inset],
      [right[0] + 0.3 - inset, left[1] + 3.2 - inset],
      [middle, left[1] + 4.8 - inset * 1.4],
      [left[0] - 0.3 + inset, left[1] + 3.2 - inset],
    ] as Array<readonly [number, number]>
  addLine(buffer, patternPath(canvas, canvas.front, flap(0), true), {
    ...SEAM_LINE,
    widthCm: 0.18,
  })
  addLine(buffer, patternPath(canvas, canvas.front, flap(0.45), true), stitchLine(denim))
  const [tip] = patternPath(canvas, canvas.front, vertical(middle, left[1] + 3.8, left[1] + 3.8))
  // У денима на клапане металлическая пуговица, у рубашки — в тон ткани.
  const buttonColor = denim ? ZIP_METAL : tip && tint(tip.color, tip.color[0] < 0.5 ? 0.45 : -0.3)
  if (tip && buttonColor) addButton(buffer, tip, denim ? 0.65 : 0.5, buttonColor)
}

/** Детали рубашки по частям: перед — планка, пуговицы и карманы, рукава — манжеты. */
function shirtDetails(pockets: PocketSpec | null): GarmentExtras {
  return (buffer, part, mesh) => {
    if (part.kind === 'torso') {
      addShirtFront(buffer, mesh)
      if (pockets) addPocketLines(buffer, mesh, pockets)
    } else if (part.kind === 'sleeve' && mesh.layout?.openBottom) addCuff(buffer, mesh, 6)
  }
}

/** Шнурки капюшона у горловины: две трубки с наконечниками. */
function addHoodCords(buffer: TrimBuffer, mesh: MeshData): void {
  if (!mesh.layout) return
  const top = patternCanvas(mesh, mesh.layout, 'top')
  for (const side of [-1, 1]) {
    const cord = patternPath(
      top,
      top.front,
      curve((t) => [side * (4 + 0.8 * t), 1 + 24 * t], 16),
    )
    addCord(buffer, cord, 0.32, 0.4, tint(colorAt(cord), colorAt(cord)[0] < 0.5 ? 0.35 : -0.1))
    // Наконечник шнурка — чуть толще и темнее.
    addCord(buffer, cord.slice(-3), 0.42, 0.4, tint(colorAt(cord), -0.35))
  }
}

/**
 * Детали худи, толстовки, свитшота или кардигана: застёжка и карманы по названию,
 * резинка низа и манжет; шнурки — только у капюшона без молнии (у молнии шнурки
 * разведены по бокам и на ткани почти не видны, поэтому не рисуются).
 */
function hoodieDetails(hooded: boolean, details: TitleDetails): GarmentExtras {
  const pockets = pocketSpecFor(details.pocket)
  return (buffer, part, mesh) => {
    if (part.kind === 'torso') {
      addRib(buffer, mesh, 6)
      addClosure(buffer, mesh, details.closure)
      if (pockets) addPocketLines(buffer, mesh, pockets)
      if (hooded && details.closure === 'none') addHoodCords(buffer, mesh)
    } else if (part.kind === 'sleeve' && mesh.layout?.openBottom) addRib(buffer, mesh, 5)
  }
}

/**
 * Джинсовая куртка: металлические пуговицы, нагрудные карманы с клапанами, кокетки,
 * рельефы, пояс и манжеты с медной строчкой (denimJacket.ts).
 */
function denimJacketDetails(details: TitleDetails): GarmentExtras {
  const pockets = pocketSpecFor(details.pocket)
  return (buffer, part, mesh) => {
    if (part.kind === 'torso') {
      addClosure(buffer, mesh, details.closure)
      if (pockets) addPocketLines(buffer, mesh, pockets, true)
    }
    addDenimJacketDetails(buffer, part, mesh)
  }
}

/**
 * Детали куртки: молния или пуговицы и манжеты. У бомбера низ и манжеты — трикотажная
 * резинка в рубчик.
 */
function jacketDetails(details: TitleDetails, bomber: boolean): GarmentExtras {
  return (buffer, part, mesh) => {
    if (part.kind === 'torso') {
      addClosure(buffer, mesh, details.closure)
      if (bomber) addRib(buffer, mesh, 6)
    } else if (part.kind === 'sleeve' && mesh.layout?.openBottom) {
      if (bomber) addRib(buffer, mesh, 5)
      else addCuff(buffer, mesh, 5)
    }
  }
}

/** Борт пиджака или пальто: однобортный или двубортный, сколько пуговиц и где. */
interface TailoredFront {
  /** Двубортный: края бортов заходят друг на друга, пуговицы в два ряда. */
  double: boolean
  /** Пуговицы по высоте в долях длины переда от горловины. */
  buttonShares: number[]
}

/** Сдвиг края верхнего борта двубортного пиджака и половина расстояния между рядами, см. */
const DOUBLE_EDGE_CM = 7
const DOUBLE_ROW_CM = 5

/**
 * Борт пиджака или пальто по середине переда: шов края борта и пуговицы. У двубортного
 * край смещён в сторону, а пуговицы идут двумя рядами.
 */
function addTailoredFront(buffer: TrimBuffer, mesh: MeshData, front: TailoredFront): void {
  if (!mesh.layout) return
  const canvas = patternCanvas(mesh, mesh.layout, 'top')
  const length = frontLength(canvas)
  const edge = front.double ? DOUBLE_EDGE_CM : 0
  addLine(buffer, patternPath(canvas, canvas.front, vertical(edge, 0.4, length - 0.4)), SEAM_LINE)
  const columns = front.double ? [-DOUBLE_ROW_CM, DOUBLE_ROW_CM] : [1.6]
  for (const share of front.buttonShares) {
    for (const offset of columns) {
      const distance = length * share
      const [point] = patternPath(canvas, canvas.front, vertical(offset, distance, distance))
      if (point) addButton(buffer, point, 0.9, tint(point.color, -0.4))
    }
  }
}

/** Пиджак или пальто по названию: двубортный ли и где пуговицы. */
function tailoredFrontFor(title: string): TailoredFront {
  const double = /двубортн|double.breasted/i.test(title)
  // У пальто и тренча перед длиннее — пуговиц больше и они ближе к горловине.
  const coat = /пальто|тренч|coat|trench/i.test(title)
  const buttonShares = coat ? [0.28, 0.4, 0.52] : double ? [0.45, 0.58] : [0.45, 0.62]
  return { double, buttonShares }
}

/** Детали пиджака или пальто: застёжка на пуговицы, рукава без манжет. */
function tailoredDetails(front: TailoredFront): GarmentExtras {
  return (buffer, part, mesh) => {
    if (part.kind === 'torso') addTailoredFront(buffer, mesh, front)
  }
}

/** Детали футболки: короткая планка или молния поло; у остальных футболок застёжки нет. */
function tshirtDetails(details: TitleDetails): GarmentExtras | undefined {
  if (details.closure === 'none') return undefined
  return (buffer, part, mesh) => {
    if (part.kind === 'torso') addClosure(buffer, mesh, details.closure)
  }
}

/** Детали по категории; у остальных категорий только общие швы и строчка. */
function categoryExtras(category: Category, title: string, details: TitleDetails) {
  const collar = collarKindFor(category, title)
  // Пиджак, жакет, пальто и тренч с лацканами — борт на пуговицах.
  if (category === 'jacket' && collar === 'lapels') return tailoredDetails(tailoredFrontFor(title))
  if (isDenimJacket(category, title)) return denimJacketDetails(details)
  const byCategory: Partial<Record<Category, GarmentExtras>> = {
    jeans: addJeansDetails,
    shirt: shirtDetails(pocketSpecFor(details.pocket)),
    hoodie: hoodieDetails(collar === 'hood', details),
    jacket: jacketDetails(details, /бомбер|bomber/i.test(title)),
    tshirt: tshirtDetails(details),
  }
  return byCategory[category]
}

/** Особые детали вещи; undefined — только общие швы и строчка. */
export function garmentExtrasFor(category: Category, title = ''): GarmentExtras | undefined {
  const details = titleDetailsFor(category, title)
  const base = categoryExtras(category, title, details)
  const sides = details.stripe !== null || details.elasticWaist || details.cuffedLegs
  const belted = isBelted(category, title)
  const cargo = isCargo(category, title)
  if (!sides && !belted && !cargo) return base
  return (buffer, part, mesh) => {
    base?.(buffer, part, mesh)
    if (sides) addSideDetails(buffer, part, mesh, details)
    if (belted && part.beltY !== undefined) addBelt(buffer, mesh, part.beltY)
    if (cargo) addCargoPocket(buffer, part, mesh)
  }
}
