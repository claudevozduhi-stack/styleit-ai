// Детали классической джинсовой куртки, нарисованные строчкой по поверхности: кокетка
// спереди и на спинке, вертикальные рельефы от нагрудных карманов до пояса, притачной
// пояс внизу и манжеты. Строчка двойная, медной ниткой денима. Металлические пуговицы
// (closureDetails.ts) и карманы с клапанами (pocket.ts) приходят из общих деталей.
// Формы общие для джинсовых курток любых марок, без узнаваемого дизайна.
import type { MeshData } from '../avatar/loft'
import type { GarmentPart } from './garment'
import { patternCanvas, patternPath, type PatternCanvas, type PatternPoint } from './patternCanvas'
import { SEAM_LINE, addLine, stitchLine, type TrimBuffer } from './seams'
import { around, frontLength, vertical } from './trimHelpers'

/** Кокетка переда и спинки: расстояние от горловины, см. */
export const FRONT_YOKE_CM = 10
export const BACK_YOKE_CM = 15
/** Пояс внизу куртки и манжеты рукавов: высота полосы, см. */
export const WAISTBAND_CM = 5
const CUFF_CM = 6
/** Рельефы переда: сдвиг от середины переда (по середине нагрудного кармана), см. */
const PANEL_OFFSET_CM = 9.5
/** Рельефы начинаются под нагрудным карманом: расстояние от горловины, см. */
const PANEL_START_CM = 28
/** Расстояние между швом и строчкой рядом, см. */
const STITCH_GAP_CM = 0.6

/** Шов и две строчки медной ниткой по одну сторону от него (двойная отстрочка денима). */
function addDenimSeam(
  buffer: TrimBuffer,
  canvas: PatternCanvas,
  column: number,
  line: (shift: number) => PatternPoint[],
): void {
  addLine(buffer, patternPath(canvas, column, line(0)), SEAM_LINE)
  for (const shift of [STITCH_GAP_CM, STITCH_GAP_CM * 2])
    addLine(buffer, patternPath(canvas, column, line(shift)), stitchLine(true))
}

/** Горизонтальная линия поперёк половины детали (перед или спинка) на расстоянии distance. */
function halfAcross(canvas: PatternCanvas, distance: number): PatternPoint[] {
  const half = canvas.quarter(distance)
  return [
    [-half, distance],
    [half, distance],
  ]
}

/** Кокетка переда и спинки (горизонтальные швы с отстрочкой ниже шва). */
function addYokes(buffer: TrimBuffer, mesh: MeshData): void {
  if (!mesh.layout) return
  const canvas = patternCanvas(mesh, mesh.layout, 'top')
  addDenimSeam(buffer, canvas, canvas.front, (shift) => halfAcross(canvas, FRONT_YOKE_CM + shift))
  addDenimSeam(buffer, canvas, canvas.back, (shift) => halfAcross(canvas, BACK_YOKE_CM + shift))
}

/** Вертикальные рельефы переда от нагрудных карманов до пояса (отстрочка к боку). */
function addFrontPanels(buffer: TrimBuffer, mesh: MeshData): void {
  if (!mesh.layout) return
  const canvas = patternCanvas(mesh, mesh.layout, 'top')
  const end = frontLength(canvas) - WAISTBAND_CM
  if (end <= PANEL_START_CM) return
  for (const side of [-1, 1]) {
    addDenimSeam(buffer, canvas, canvas.front, (shift) =>
      vertical(side * (PANEL_OFFSET_CM + shift), PANEL_START_CM, end),
    )
  }
}

/** Пояс внизу или манжет: шов по окружности на высоте heightCm от низа и строчки. */
function addBand(buffer: TrimBuffer, mesh: MeshData, heightCm: number): void {
  if (!mesh.layout?.openBottom) return
  const canvas = patternCanvas(mesh, mesh.layout, 'bottom')
  addLine(buffer, patternPath(canvas, canvas.front, around(canvas, heightCm), false), SEAM_LINE)
  for (const distance of [heightCm - STITCH_GAP_CM, STITCH_GAP_CM]) {
    addLine(
      buffer,
      patternPath(canvas, canvas.front, around(canvas, distance), false),
      stitchLine(true),
    )
  }
}

/** Детали джинсовой куртки на её частях: кокетки, рельефы и пояс туловища, манжеты рукавов. */
export function addDenimJacketDetails(buffer: TrimBuffer, part: GarmentPart, mesh: MeshData): void {
  if (part.kind === 'torso') {
    addYokes(buffer, mesh)
    addFrontPanels(buffer, mesh)
    addBand(buffer, mesh, WAISTBAND_CM)
  } else if (part.kind === 'sleeve') addBand(buffer, mesh, CUFF_CM)
}
