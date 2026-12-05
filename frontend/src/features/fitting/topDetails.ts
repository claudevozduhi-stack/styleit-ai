// Детали вещи, нарисованные кодом по поверхности: планка и пуговицы рубашки, кокетка,
// манжеты; карманы (кенгуру, по бокам от молнии, нагрудные с клапанами), резинка и
// шнурки худи; застёжки (closureDetails.ts); лампасы, резинка в поясе и манжеты брюк
// (sideDetails.ts). Что рисовать, узнаётся по категории и названию (titleDetails.ts).
// Формы общие, без узнаваемого дизайна марок.
import type { MeshData } from '../avatar/loft'
import type { Category } from '../../types/catalog'
import type { GarmentPart } from './garment'
import { addClosure } from './closureDetails'
import { collarKindFor } from './collars'
import { addJeansDetails } from './jeansDetails'
import { curve, patternCanvas, patternPath } from './patternCanvas'
import { insetOutline, pocketSpecFor, type PocketSpec } from './pocket'
import { SEAM_LINE, addLine, stitchLine, type TrimBuffer } from './seams'
import { addSideDetails } from './sideDetails'
import { titleDetailsFor, type TitleDetails } from './titleDetails'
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
function addPocketLines(buffer: TrimBuffer, mesh: MeshData, spec: PocketSpec): void {
  if (!mesh.layout) return
  const canvas = patternCanvas(mesh, mesh.layout, spec.edge)
  for (const outline of spec.outlines) {
    addLine(buffer, patternPath(canvas, canvas.front, outline.points, true), SEAM_LINE)
    const stitched = insetOutline(outline.points, 0.5)
    addLine(buffer, patternPath(canvas, canvas.front, stitched, true), stitchLine(false))
    if (spec.flaps) addFlap(buffer, mesh, outline.points)
  }
}

/** Клапан над верхом кармана: острый низ, строчка и пуговица на острие. */
function addFlap(buffer: TrimBuffer, mesh: MeshData, points: PocketSpec['outlines'][0]['points']) {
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
  addLine(buffer, patternPath(canvas, canvas.front, flap(0.45), true), stitchLine(false))
  const [tip] = patternPath(canvas, canvas.front, vertical(middle, left[1] + 3.8, left[1] + 3.8))
  if (tip) addButton(buffer, tip, 0.5, tint(tip.color, tip.color[0] < 0.5 ? 0.45 : -0.3))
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

/** Детали куртки: молния или кнопки и манжеты. */
function jacketDetails(details: TitleDetails): GarmentExtras {
  return (buffer, part, mesh) => {
    if (part.kind === 'torso') addClosure(buffer, mesh, details.closure)
    else if (part.kind === 'sleeve' && mesh.layout?.openBottom) addCuff(buffer, mesh, 5)
  }
}

/** Пиджак или жакет: борт с двумя пуговицами по середине переда вместо молнии. */
function addTailoredFront(buffer: TrimBuffer, mesh: MeshData): void {
  if (!mesh.layout) return
  const canvas = patternCanvas(mesh, mesh.layout, 'top')
  const length = frontLength(canvas)
  addLine(buffer, patternPath(canvas, canvas.front, vertical(0, 0.4, length - 0.4)), SEAM_LINE)
  for (const distance of [length * 0.45, length * 0.62]) {
    const [point] = patternPath(canvas, canvas.front, vertical(1.6, distance, distance))
    if (point) addButton(buffer, point, 0.9, tint(point.color, -0.4))
  }
}

/** Детали пиджака: застёжка на пуговицы, рукава без манжет. */
const tailoredDetails: GarmentExtras = (buffer, part, mesh) => {
  if (part.kind === 'torso') addTailoredFront(buffer, mesh)
}

/** Пиджаки и жакеты в категории курток узнаются по названию товара. */
const TAILORED_TITLE = /жакет|пиджак|блейзер|blazer/i

/** Детали по категории; у остальных категорий только общие швы и строчка. */
function categoryExtras(category: Category, title: string, details: TitleDetails) {
  if (category === 'jacket' && TAILORED_TITLE.test(title)) return tailoredDetails
  const byCategory: Partial<Record<Category, GarmentExtras>> = {
    jeans: addJeansDetails,
    shirt: shirtDetails(pocketSpecFor(details.pocket)),
    hoodie: hoodieDetails(collarKindFor(category, title) === 'hood', details),
    jacket: jacketDetails(details),
  }
  return byCategory[category]
}

/** Особые детали вещи; undefined — только общие швы и строчка. */
export function garmentExtrasFor(category: Category, title = ''): GarmentExtras | undefined {
  const details = titleDetailsFor(category, title)
  const base = categoryExtras(category, title, details)
  const sides = details.stripe !== null || details.elasticWaist || details.cuffedLegs
  if (!sides) return base
  return (buffer, part, mesh) => {
    base?.(buffer, part, mesh)
    addSideDetails(buffer, part, mesh, details)
  }
}
