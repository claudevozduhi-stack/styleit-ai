// Детали брюк и спортивных вещей по названию: контрастная полоса по боковому шву (лампас),
// серая вставка или кант по рукаву, резинка в поясе со строчками и шнурком, трикотажные
// манжеты внизу штанин. Одна полоса вместо фирменных «трёх полосок»: без узнаваемого
// дизайна марок.
import type { MeshData, Rgb } from '../avatar/loft'
import { ELASTIC_CUFF } from './elasticGathers'
import type { GarmentPart } from './garment'
import { patternCanvas, patternPath } from './patternCanvas'
import { addLine, stitchLine, type LineStyle, type TrimBuffer } from './seams'
import { columnPath, edgePath } from './surfacePath'
import type { SideStripe, TitleDetails } from './titleDetails'
import { addRib, colorAt, tint } from './trimHelpers'
import { addCord } from './trimShapes'

/** Ширина одной полоски, из которых набирается широкая полоса: она ложится по изгибу. */
const STRIP_CM = 0.5
/** Где кант у края рукава, см от края. */
const PIPING_FROM_EDGE_CM = 1.2
/** Строчки каналов резинки в поясе, см от верха. */
const ELASTIC_ROWS_CM = [1.4, 2.6]

/** Цвет контрастной полосы: светлая на тёмной ткани, тёмная на светлой. */
export function stripeColor(fabric: Rgb): Rgb {
  const luminance = 0.2126 * fabric[0] + 0.7152 * fabric[1] + 0.0722 * fabric[2]
  return luminance < 0.45 ? [0.93, 0.93, 0.92] : tint(fabric, -0.75)
}

/** Столбец бокового шва детали, который дальше от середины тела (снаружи ноги или руки). */
export function outerSeamColumn(mesh: MeshData): number {
  const layout = mesh.layout as NonNullable<MeshData['layout']>
  const middle = Math.round((layout.firstRow + layout.lastRow) / 2)
  const half = (layout.columns - 1) / 2
  const x = (column: number) =>
    Math.abs(mesh.positions[(middle * layout.columns + column) * 3] as number)
  return x(0) >= x(half) ? 0 : half
}

/** Широкая полоса по столбцу column: несколько узких полосок рядом, по изгибу ткани. */
function addStripe(buffer: TrimBuffer, mesh: MeshData, column: number, stripe: SideStripe): void {
  const layout = mesh.layout as NonNullable<MeshData['layout']>
  const count = Math.max(1, Math.round(stripe.widthCm / STRIP_CM))
  const style: LineStyle = {
    widthCm: (stripe.widthCm / count) * 1.15,
    dashCm: Infinity,
    gapCm: 0,
    liftCm: 0.04,
    color: (fabric) => stripe.color ?? stripeColor(fabric),
  }
  for (let index = 0; index < count; index += 1) {
    const offset = -stripe.widthCm / 2 + (index + 0.5) * (stripe.widthCm / count)
    addLine(buffer, columnPath(mesh, layout, column, offset), style)
  }
}

/** Полоса или кант для детали part: лампас по бокам брюк и футболки, полоса по рукаву. */
function addStripeFor(
  buffer: TrimBuffer,
  part: GarmentPart,
  mesh: MeshData,
  stripe: SideStripe,
): void {
  const layout = mesh.layout
  if (!layout) return
  if (stripe.place === 'side') {
    if (part.kind === 'leg') addStripe(buffer, mesh, outerSeamColumn(mesh), stripe)
    // Туловище (верх брюк или футболка): полосы по обоим бокам.
    if (part.kind === 'torso')
      for (const column of [0, (layout.columns - 1) / 2]) addStripe(buffer, mesh, column, stripe)
    return
  }
  if (part.kind !== 'sleeve') return
  // Узкий кант — по краю рукава, широкая полоса — вдоль рукава снаружи.
  if (stripe.widthCm < 1 && layout.openBottom) {
    const style: LineStyle = {
      widthCm: stripe.widthCm,
      dashCm: Infinity,
      gapCm: 0,
      liftCm: 0.04,
      color: (fabric) => stripe.color ?? stripeColor(fabric),
    }
    addLine(buffer, edgePath(mesh, layout, 'bottom', PIPING_FROM_EDGE_CM), style)
  } else if (stripe.widthCm >= 1) addStripe(buffer, mesh, outerSeamColumn(mesh), stripe)
}

/** Резинка в поясе: строчки каналов и шнурок с концами спереди. */
function addElasticWaist(buffer: TrimBuffer, mesh: MeshData, drawstring: boolean): void {
  const layout = mesh.layout
  if (!layout) return
  for (const distance of ELASTIC_ROWS_CM)
    addLine(buffer, edgePath(mesh, layout, 'top', distance), stitchLine(false))
  if (!drawstring) return
  const canvas = patternCanvas(mesh, layout, 'top')
  for (const side of [-1, 1]) {
    const cord = patternPath(canvas, canvas.front, [
      [side * 1.2, 2],
      [side * 2.2, 9],
      [side * 2.6, 16],
    ])
    const color = tint(colorAt(cord), colorAt(cord)[0] < 0.5 ? 0.35 : -0.1)
    addCord(buffer, cord, 0.3, 0.35, color)
  }
}

/** Детали брюк и спортивных вещей по названию для части part. */
export function addSideDetails(
  buffer: TrimBuffer,
  part: GarmentPart,
  mesh: MeshData,
  details: TitleDetails,
): void {
  if (details.stripe) addStripeFor(buffer, part, mesh, details.stripe)
  if (details.elasticWaist && part.kind === 'torso' && mesh.layout?.openTop)
    addElasticWaist(buffer, mesh, details.drawstring)
  if (details.cuffedLegs && part.kind === 'leg' && mesh.layout?.openBottom)
    addRib(buffer, mesh, ELASTIC_CUFF.bandCm)
}
