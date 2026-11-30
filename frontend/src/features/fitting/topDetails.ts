// Детали верха, нарисованные кодом по поверхности: планка и пуговицы рубашки, кокетка,
// манжеты; карман-кенгуру, резинка и шнурки худи; молния куртки. Формы общие, без
// узнаваемого дизайна марок.
import type { MeshData, Rgb } from '../avatar/loft'
import type { Category } from '../../types/catalog'
import type { GarmentPart } from './garment'
import { collarKindFor } from './collars'
import { addJeansDetails } from './jeansDetails'
import {
  curve,
  patternCanvas,
  patternPath,
  type PatternCanvas,
  type PatternPoint,
} from './patternCanvas'
import { SEAM_LINE, addLine, stitchLine, type LineStyle, type TrimBuffer } from './seams'
import { columnLength, type SurfacePoint } from './surfacePath'
import { addButton, addCord } from './trimShapes'

/** Дополнительные детали вещи: рисуются для каждой части вместе со швами. */
export type GarmentExtras = (buffer: TrimBuffer, part: GarmentPart, mesh: MeshData) => void

/** Затемнить или осветлить цвет: share > 0 — к белому, < 0 — к чёрному. */
function tint(color: Rgb, share: number): Rgb {
  const target = share > 0 ? 1 : 0
  const amount = Math.abs(share)
  return [
    color[0] + (target - color[0]) * amount,
    color[1] + (target - color[1]) * amount,
    color[2] + (target - color[2]) * amount,
  ]
}

/** Длина детали по середине переда от края до края, см. */
function frontLength(canvas: PatternCanvas): number {
  return columnLength(canvas.mesh, canvas.layout, Math.round(canvas.front))
}

/** Вертикальная линия выкройки на сдвиге offset от середины между расстояниями from и to. */
function vertical(offset: number, from: number, to: number): PatternPoint[] {
  return [
    [offset, from],
    [offset, to],
  ]
}

/** Горизонтальная линия поперёк половины детали: от бокового шва до бокового шва. */
function across(canvas: PatternCanvas, distance: number): PatternPoint[] {
  const half = canvas.quarter(distance)
  return [
    [-half, distance],
    [half, distance],
  ]
}

/** Цвет пуговицы или молнии по ткани в этой точке. */
function colorAt(path: SurfacePoint[]): Rgb {
  return (path[0] as SurfacePoint).color
}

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
    const [point] = patternPath(canvas, canvas.front, [
      [0, distance],
      [0, distance],
    ])
    if (point)
      addButton(buffer, point, 0.55, tint(point.color, point.color[0] < 0.5 ? 0.45 : -0.12))
  }
  // Стойка воротника и кокетка спинки.
  addLine(buffer, patternPath(canvas, canvas.front, across(canvas, 3.2)), SEAM_LINE)
  addLine(buffer, patternPath(canvas, canvas.back, across(canvas, 3.2)), SEAM_LINE)
  addLine(buffer, patternPath(canvas, canvas.back, across(canvas, 12)), SEAM_LINE)
  addLine(buffer, patternPath(canvas, canvas.back, across(canvas, 12.5)), stitchLine(false))
}

/** Манжета у края рукава: шов манжеты и строчки по ней. */
function addCuff(buffer: TrimBuffer, mesh: MeshData, heightCm: number): void {
  if (!mesh.layout) return
  const canvas = patternCanvas(mesh, mesh.layout, 'bottom')
  addLine(buffer, patternPath(canvas, canvas.front, around(canvas, heightCm), false), SEAM_LINE)
  addLine(
    buffer,
    patternPath(canvas, canvas.front, around(canvas, heightCm - 0.5), false),
    stitchLine(false),
  )
}

/** Замкнутая линия по окружности на расстоянии distance от края (через переднюю середину). */
function around(canvas: PatternCanvas, distance: number): PatternPoint[] {
  const half = canvas.quarter(distance) * 2
  return [
    [-half, distance],
    [half, distance],
  ]
}

/** Полоски резинки: частые неглубокие бороздки вдоль высоты. */
const RIB_LINE: LineStyle = {
  ...SEAM_LINE,
  widthCm: 0.09,
  color: (fabric) => [fabric[0] * 0.8, fabric[1] * 0.8, fabric[2] * 0.8],
}
const RIB_STEP_CM = 0.55

/** Резинка трикотажа у края: полоса heightCm с бороздками и шов над ней. */
function addRib(buffer: TrimBuffer, mesh: MeshData, heightCm: number): void {
  if (!mesh.layout) return
  const canvas = patternCanvas(mesh, mesh.layout, 'bottom')
  const half = canvas.quarter(heightCm / 2) * 2
  for (let offset = -half; offset < half; offset += RIB_STEP_CM) {
    addLine(
      buffer,
      patternPath(canvas, canvas.front, vertical(offset, 0.2, heightCm - 0.2)),
      RIB_LINE,
    )
  }
  addLine(buffer, patternPath(canvas, canvas.front, around(canvas, heightCm), false), SEAM_LINE)
}

/** Худи: карман-кенгуру спереди и шнурки капюшона у горловины (только если есть капюшон). */
function addHoodieFront(buffer: TrimBuffer, mesh: MeshData, hooded: boolean): void {
  if (!mesh.layout) return
  const bottom = patternCanvas(mesh, mesh.layout, 'bottom')
  const pocket = (inset: number): PatternPoint[] => [
    [-16 + inset, 7 + inset],
    [16 - inset, 7 + inset],
    [16 - inset, 13],
    [12 - inset, 24 - inset],
    [-12 + inset, 24 - inset],
    [-16 + inset, 13],
  ]
  addLine(buffer, patternPath(bottom, bottom.front, pocket(0), true), SEAM_LINE)
  addLine(buffer, patternPath(bottom, bottom.front, pocket(0.5), true), stitchLine(false))
  addRib(buffer, mesh, 6)
  if (!hooded) return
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

/** Цвет металла молнии (sRGB). */
const ZIP_METAL: Rgb = [0.66, 0.66, 0.68]

/** Куртка: молния по середине переда с тесьмой, зубцами, бегунком и отстрочкой. */
function addJacketZip(buffer: TrimBuffer, mesh: MeshData): void {
  if (!mesh.layout) return
  const canvas = patternCanvas(mesh, mesh.layout, 'top')
  const length = frontLength(canvas)
  const line = vertical(0, 0.5, length - 0.5)
  const tape: LineStyle = {
    ...SEAM_LINE,
    widthCm: 1.2,
    liftCm: 0.06,
    color: (fabric) => tint(fabric, -0.55),
  }
  const teeth: LineStyle = {
    widthCm: 0.55,
    dashCm: 0.2,
    gapCm: 0.12,
    liftCm: 0.12,
    color: () => ZIP_METAL,
  }
  addLine(buffer, patternPath(canvas, canvas.front, line), tape)
  addLine(buffer, patternPath(canvas, canvas.front, line), teeth)
  const puller: LineStyle = {
    widthCm: 0.9,
    dashCm: Infinity,
    gapCm: 0,
    liftCm: 0.25,
    color: () => ZIP_METAL,
  }
  addLine(buffer, patternPath(canvas, canvas.front, vertical(0, 1.2, 4.2)), puller)
  for (const side of [-1, 1]) {
    addLine(
      buffer,
      patternPath(canvas, canvas.front, vertical(side * 1.3, 0.4, length - 0.4)),
      stitchLine(false),
    )
  }
}

/** Детали рубашки по частям: перед — планка и пуговицы, рукава — манжеты. */
const shirtDetails: GarmentExtras = (buffer, part, mesh) => {
  if (part.kind === 'torso') addShirtFront(buffer, mesh)
  else if (part.kind === 'sleeve' && mesh.layout?.openBottom) addCuff(buffer, mesh, 6)
}

/** Детали худи: карман, резинка низа и шнурки на туловище, резинка на манжетах. */
function hoodieDetails(hooded: boolean): GarmentExtras {
  return (buffer, part, mesh) => {
    if (part.kind === 'torso') addHoodieFront(buffer, mesh, hooded)
    else if (part.kind === 'sleeve' && mesh.layout?.openBottom) addRib(buffer, mesh, 5)
  }
}

/** Пиджак или жакет: борт с двумя пуговицами по середине переда вместо молнии. */
function addTailoredFront(buffer: TrimBuffer, mesh: MeshData): void {
  if (!mesh.layout) return
  const canvas = patternCanvas(mesh, mesh.layout, 'top')
  const length = frontLength(canvas)
  addLine(buffer, patternPath(canvas, canvas.front, vertical(0, 0.4, length - 0.4)), SEAM_LINE)
  for (const distance of [length * 0.45, length * 0.62]) {
    const [point] = patternPath(canvas, canvas.front, [
      [1.6, distance],
      [1.6, distance],
    ])
    if (point) addButton(buffer, point, 0.9, tint(point.color, -0.4))
  }
}

/** Детали куртки: молния и манжеты. */
const jacketDetails: GarmentExtras = (buffer, part, mesh) => {
  if (part.kind === 'torso') addJacketZip(buffer, mesh)
  else if (part.kind === 'sleeve' && mesh.layout?.openBottom) addCuff(buffer, mesh, 5)
}

/** Детали пиджака: застёжка на пуговицы, рукава без манжет. */
const tailoredDetails: GarmentExtras = (buffer, part, mesh) => {
  if (part.kind === 'torso') addTailoredFront(buffer, mesh)
}

/** Пиджаки и жакеты в категории курток узнаются по названию товара. */
const TAILORED_TITLE = /жакет|пиджак|блейзер|blazer/i

/** Особые детали вещи; у остальных категорий только общие швы и строчка. */
export function garmentExtrasFor(category: Category, title = ''): GarmentExtras | undefined {
  if (category === 'jacket' && TAILORED_TITLE.test(title)) return tailoredDetails
  const byCategory: Partial<Record<Category, GarmentExtras>> = {
    jeans: addJeansDetails,
    shirt: shirtDetails,
    // Шнурки бывают только у капюшона: у свитшота и олимпийки их нет.
    hoodie: hoodieDetails(collarKindFor(category, title) === 'hood'),
    jacket: jacketDetails,
  }
  return byCategory[category]
}
