// Брюки-карго: объёмные накладные карманы снаружи бедра с клапаном на пуговице. Рисуются
// строчкой по штанине, как карманы рубашки и джинсов: шов края, отстрочка, складка-«меха»
// по бокам кармана, клапан с тенью под ним. Формы общие, без узнаваемого дизайна марок.
import type { MeshData } from '../avatar/loft'
import type { Category } from '../../types/catalog'
import type { GarmentPart } from './garment'
import { patternCanvas, patternPath, type PatternPoint } from './patternCanvas'
import { insetOutline } from './pocket'
import { SEAM_LINE, addLine, stitchLine, type LineStyle, type TrimBuffer } from './seams'
import { outerSeamColumn } from './sideDetails'
import { tint } from './trimHelpers'
import { addButton } from './trimShapes'

/** Брюки или джинсы карго по названию. */
export function isCargo(category: Category, title = ''): boolean {
  return (category === 'trousers' || category === 'jeans') && /карго|cargo/i.test(title)
}

/** Карман: полуширина, верх (от верха штанины), высота, см. */
const POCKET_HALF_WIDTH_CM = 8
export const POCKET_TOP_CM = 16
const POCKET_HEIGHT_CM = 19
/** Клапан: выступ за края кармана, высота, см. */
const FLAP_OVERHANG_CM = 0.5
const FLAP_HEIGHT_CM = 5.5
/** Складка-«меха» по бокам кармана: на столько внутрь от края, см. */
const BELLOWS_INSET_CM = 1.1

/** Тень под клапаном: тёмная полоса у его нижнего края. */
const FLAP_SHADOW: LineStyle = {
  widthCm: 0.5,
  dashCm: Infinity,
  gapCm: 0,
  liftCm: 0.02,
  color: (fabric) => tint(fabric, -0.45),
}

/** Прямоугольник выкройки от (left, top) до (right, bottom) с обходом против часовой. */
function box(left: number, right: number, top: number, bottom: number): PatternPoint[] {
  return [
    [left, top],
    [left, bottom],
    [right, bottom],
    [right, top],
  ]
}

/** Карман карго на штанине: край, отстрочка, меха, клапан с тенью и пуговица. */
export function addCargoPocket(buffer: TrimBuffer, part: GarmentPart, mesh: MeshData): void {
  if (part.kind !== 'leg' || !mesh.layout) return
  const canvas = patternCanvas(mesh, mesh.layout, 'top')
  const center = outerSeamColumn(mesh)
  const half = POCKET_HALF_WIDTH_CM
  const bottom = POCKET_TOP_CM + POCKET_HEIGHT_CM
  const pocket = box(-half, half, POCKET_TOP_CM, bottom)
  addLine(buffer, patternPath(canvas, center, pocket, true), SEAM_LINE)
  addLine(buffer, patternPath(canvas, center, insetOutline(pocket, 0.5), true), stitchLine(false))
  for (const side of [-1, 1]) {
    const x = side * (half - BELLOWS_INSET_CM)
    addLine(
      buffer,
      patternPath(canvas, center, [
        [x, POCKET_TOP_CM + FLAP_HEIGHT_CM],
        [x, bottom - 0.4],
      ]),
      SEAM_LINE,
    )
  }
  const flapBottom = POCKET_TOP_CM - 1 + FLAP_HEIGHT_CM
  const edge = half + FLAP_OVERHANG_CM
  const flap = box(-edge, edge, POCKET_TOP_CM - 1, flapBottom)
  addLine(buffer, patternPath(canvas, center, flap, true), { ...SEAM_LINE, widthCm: 0.18 })
  addLine(buffer, patternPath(canvas, center, insetOutline(flap, 0.5), true), stitchLine(false))
  addLine(
    buffer,
    patternPath(canvas, center, [
      [-edge, flapBottom + 0.3],
      [edge, flapBottom + 0.3],
    ]),
    FLAP_SHADOW,
  )
  const [tip] = patternPath(canvas, center, [
    [0, flapBottom - 1.6],
    [0, flapBottom - 1.6],
  ])
  if (tip) addButton(buffer, tip, 0.6, tint(tip.color, tip.color[0] < 0.5 ? 0.4 : -0.35))
}
