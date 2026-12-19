// Пояс тренча, пальто и платья «с поясом»: ткань на талии стянута поясом, над и под ним
// мягко напускается, а сам пояс — полоса той же ткани по окружности с пряжкой спереди и
// свободным концом. Формы общие, без узнаваемого дизайна марок. Чистые функции без three.js.
import type { GridLayout, MeshData, Rgb } from '../avatar/loft'
import { sectionAt, type BodyModel, type Section } from '../avatar/sections'
import type { Category } from '../../types/catalog'
import { ringCenter } from './bodyClearance'
import { ZIP_METAL } from './closureDetails'
import { patternCanvas } from './patternCanvas'
import { recenterSection } from './recenter'
import { addLine, type LineStyle, type TrimBuffer } from './seams'
import { gridPoint, pathLength, rowPath, type SurfacePoint } from './surfacePath'
import { tint } from './trimHelpers'

/** Категории, у которых «с поясом» — завязанный на талии пояс, а не пояс брюк. */
const BELTED_CATEGORIES: ReadonlySet<Category> = new Set(['jacket', 'dress'])

/** Вещь с поясом на талии по категории и названию. */
export function isBelted(category: Category, title = ''): boolean {
  return BELTED_CATEGORIES.has(category) && /(?<![а-яё])поясом|belted/i.test(title)
}

/** Полуширина «стяжки» по высоте (σ гауссова колокола), см. */
const CINCH_SPREAD_CM = 6
/** Запас ткани под поясом: пояс стягивает до тела с одеждой под ним, см. */
export const BELT_EASE_CM = 4

/** Насколько сечение на высоте y стянуто поясом на талии waistY: 1 на талии, 0 вдали. */
export function cinchWeight(y: number, waistY: number): number {
  const t = (y - waistY) / CINCH_SPREAD_CM
  return Math.exp(-t * t)
}

/**
 * Сечения туловищной детали, стянутые поясом: у талии контур ткани подходит к контуру
 * тела (запас дальше задаётся beltEase), выше и ниже плавно возвращается к своему крою.
 */
export function cinchSections(body: BodyModel, sections: Section[]): Section[] {
  const waistY = body.landmarks.waistY
  return sections.map((section) => {
    const weight = cinchWeight(section.y, waistY)
    if (weight < 0.01 || !section.radii) return section
    // Тело — от того же центра, что и ткань: радиусы сравниваются по одним углам.
    const raw = sectionAt(body.parts.torso.sections, section.y)
    const bodySection = recenterSection(raw, section.centerX, section.centerZ ?? 0)
    const bodyRadii = bodySection.radii
    if (!bodyRadii || bodyRadii.length !== section.radii.length) return section
    const radii = section.radii.map(
      (radius, k) => radius + ((bodyRadii[k] as number) - radius) * weight,
    )
    const grown = radii.reduce((sum, radius) => sum + radius, 0)
    const before = section.radii.reduce((sum, radius) => sum + radius, 0)
    return { ...section, radii, girth: section.girth * (grown / before) }
  })
}

/** Запас у талии под поясом: запас кроя easeCm плавно сменяется BELT_EASE_CM. */
export function beltEase(easeCm: number, y: number, waistY: number): number {
  const weight = cinchWeight(y, waistY)
  return easeCm + (Math.min(BELT_EASE_CM, easeCm) - easeCm) * weight
}

/** Ширина пояса, см; пряжка и свободный конец. */
const BELT_WIDTH_CM = 3.6
const BUCKLE_HALF_WIDTH_CM = 2.8
const BUCKLE_HALF_HEIGHT_CM = 2.4
const TAIL_OFFSET_CM = 6
const TAIL_LENGTH_CM = 14

/** Полоса пояса: та же ткань в тени над поверхностью — темнее, приподнята над тканью. */
function beltStyle(widthCm: number, liftCm: number): LineStyle {
  return {
    widthCm,
    dashCm: Infinity,
    gapCm: 0,
    liftCm,
    color: (fabric: Rgb) => tint(fabric, -0.22),
  }
}

/** Пряжка: металлическая рамка. */
const BUCKLE_STYLE: LineStyle = {
  widthCm: 0.45,
  dashCm: Infinity,
  gapCm: 0,
  liftCm: 0.55,
  color: () => ZIP_METAL,
}

/** Ряд сетки, чьё кольцо ближе всего к высоте beltY. null — у детали нет решётки. */
export function beltRow(mesh: MeshData, beltY: number): number | null {
  const layout = mesh.layout
  if (!layout) return null
  let best: { row: number; gap: number } | null = null
  for (let row = layout.firstRow; row <= layout.lastRow; row += 1) {
    const gap = Math.abs(ringCenter(mesh.positions, row, layout.columns)[1] - beltY)
    if (!best || gap < best.gap) best = { row, gap }
  }
  return best?.row ?? null
}

/** Точка сетки в ряду row на столбце column (по кругу). */
function pointAt(mesh: MeshData, row: number, column: number): SurfacePoint {
  const layout = mesh.layout as GridLayout
  const around = layout.columns - 1
  return gridPoint(mesh, layout, row, ((Math.round(column) % around) + around) % around)
}

/** Сколько столбцов сетки приходится на widthCm по окружности ряда row. */
function columnsFor(mesh: MeshData, row: number, widthCm: number): number {
  const layout = mesh.layout as GridLayout
  const ring = rowPath(mesh, layout, row)
  return Math.max(1, Math.round(widthCm / (pathLength(ring) / (layout.columns - 1))))
}

/**
 * Пояс на туловищной детали на высоте beltY: полоса по ряду сетки (не по выкройке от
 * горловины: у пальто с лацканами край переда опущен вырезом), пряжка спереди и конец.
 */
export function addBelt(buffer: TrimBuffer, mesh: MeshData, beltY: number): void {
  const layout = mesh.layout
  const row = beltRow(mesh, beltY)
  if (!layout || row === null) return
  addLine(buffer, rowPath(mesh, layout, row), beltStyle(BELT_WIDTH_CM, 0.3))
  const front = patternCanvas(mesh, layout, 'bottom').front
  // Пряжка: рамка по рядам выше и ниже пояса и столбцам по бокам от середины переда.
  const upper = beltRow(mesh, beltY + BUCKLE_HALF_HEIGHT_CM) ?? row
  const lower = beltRow(mesh, beltY - BUCKLE_HALF_HEIGHT_CM) ?? row
  const side = columnsFor(mesh, row, BUCKLE_HALF_WIDTH_CM)
  const frame = [
    pointAt(mesh, upper, front - side),
    pointAt(mesh, upper, front + side),
    pointAt(mesh, lower, front + side),
    pointAt(mesh, lower, front - side),
    pointAt(mesh, upper, front - side),
  ]
  addLine(buffer, frame, BUCKLE_STYLE)
  // Конец пояса продет в пряжку и свисает чуть сбоку от неё.
  const tailColumn = front + columnsFor(mesh, row, TAIL_OFFSET_CM)
  const tailEnd = beltRow(mesh, beltY - TAIL_LENGTH_CM) ?? row
  const tail: SurfacePoint[] = []
  for (let current = row; current >= tailEnd; current -= 1)
    tail.push(pointAt(mesh, current, tailColumn))
  if (tail.length > 1) addLine(buffer, tail, beltStyle(BELT_WIDTH_CM * 0.95, 0.5))
}
