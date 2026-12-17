// Вырез горловины по названию товара: V-образный и открытый круглый. Меняет готовую сетку
// туловищной детали (после отодвигания от тела): край горловины спереди опускается по самой
// поверхности ткани, вершины под ним сжимаются вниз, подгиб едет вместе с краем. Новых
// вершин нет, поэтому строчка, подгиб изнутри и затенение следуют за новым краем сами.
// Чистые функции без three.js.
import { gridNormals, smoothNormalsVertically } from '../avatar/loftGrid'
import { partRows, type MeshData } from '../avatar/loft'
import type { ClothingCategory as Category } from '../../types/catalog'
import { columnPaths } from './quilting'
import type { GarmentSpec } from './garment'
import { collarKindFor, type CollarKind } from './collars'

/** Форма выреза: глубина посередине переда и ширина по углу от середины. */
export interface NecklineCut {
  kind: 'v' | 'scoop'
  /** Глубина выреза от края горловины по ткани, см. */
  depthCm: number
  /** Половина ширины выреза: угол от середины переда, где вырез сходит на нет, рад. */
  halfAngle: number
}

/** Направление середины переда в плане (от +X к +Z): тело смотрит в +Z. */
const FRONT = Math.PI / 2

/** Насколько ниже края сжимаются вершины столбца: ткань под вырезом не рвётся ступенькой. */
const NECK_ZONE_CM = 26

/** Категории с горловиной (верх и платья). */
const NECKED: ReadonlySet<Category> = new Set(['tshirt', 'shirt', 'hoodie', 'dress'])

/** V-вырез: глубина и ширина у основания шеи. */
const V_NECK: NecklineCut = { kind: 'v', depthCm: 15, halfAngle: 0.7 }
/** Вырез кардигана: до первой пуговицы на груди. */
const CARDIGAN_NECK: NecklineCut = { kind: 'v', depthCm: 20, halfAngle: 0.6 }
/** Расстёгнутая верхняя пуговица рубашки: неглубокий узкий вырез под воротником. */
const OPEN_COLLAR_NECK: NecklineCut = { kind: 'v', depthCm: 7, halfAngle: 0.4 }
/** Вырез пиджака и пальто между лацканами: до первой пуговицы на груди. */
const LAPEL_NECK: NecklineCut = { kind: 'v', depthCm: 18, halfAngle: 0.55 }
/** Открытый круглый вырез (лодочка, «круглый вырез» у платьев). */
const SCOOP_NECK: NecklineCut = { kind: 'scoop', depthCm: 6, halfAngle: 1.05 }

/** Высокий воротник: водолазка, «с высоким воротником» или «высокой горловиной». */
export const HIGH_COLLAR_TITLE = /высок\S* (воротник|горлов)|водолаз|mock neck|turtleneck/i

/** Кардиган: вязаная кофта на пуговицах (в каталоге — категория худи). */
export function isCardigan(category: Category, title = ''): boolean {
  return category === 'hoodie' && /кардиган|cardigan/i.test(title)
}

/**
 * Крой верха с горловиной по названию: у кардигана и у джемпера, свитера или свитшота без
 * воротника (collarless) горловина у основания шеи, а не под подбородком, как у худи, —
 * иначе вырез поднимается по шее воронкой.
 */
export function specWithNeckline(
  spec: GarmentSpec,
  category: Category,
  title = '',
  collar: CollarKind = 'none',
): GarmentSpec {
  // Куртка с отложным воротником или лацканами открыта у шеи, как рубашка: ткань не
  // поднимается по шее до подбородка, воротник лежит на горловине.
  if (category === 'jacket' && (collar === 'shirt' || collar === 'lapels')) {
    return { ...spec, torso: (l, h) => [spec.torso(l, h)[0], l.neckBaseY + JACKET_NECK_RISE * h] }
  }
  if (!isCardigan(category, title) && !(category === 'hoodie' && collar === 'none')) return spec
  return { ...spec, torso: (l, h) => [spec.torso(l, h)[0], l.neckBaseY] }
}

/** Горловина куртки с отложным воротником над основанием шеи (доля роста), как у рубашки. */
const JACKET_NECK_RISE = 0.01

/** Вырез по категории и названию; null — горловина фасона без изменений. */
export function necklineFor(category: Category, title = ''): NecklineCut | null {
  // Пиджак, жакет, пальто с лацканами открыты спереди до первой пуговицы.
  if (category === 'jacket') return collarKindFor(category, title) === 'lapels' ? LAPEL_NECK : null
  if (!NECKED.has(category)) return null
  // Кардиган на пуговицах застёгивается ниже горловины: спереди глубокий V-вырез.
  // Кардиган с высоким воротником застёгивается до шеи — выреза нет, сверху стойка.
  if (isCardigan(category, title)) return HIGH_COLLAR_TITLE.test(title) ? null : CARDIGAN_NECK
  if (/v-образн|v-вырез|v-neck|клиновидн/i.test(title)) return V_NECK
  // Рубашка с отложным воротником носится с расстёгнутой верхней пуговицей.
  if (category === 'shirt' && collarKindFor(category, title) === 'shirt') return OPEN_COLLAR_NECK
  if (/глубок\S* вырез|scoop|вырез-лодочк|лодочк/i.test(title)) return SCOOP_NECK
  return null
}

/** Угол от середины переда, 0..π. */
export function angleFromFront(angle: number): number {
  const delta = (((angle - FRONT) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)
  return Math.min(delta, 2 * Math.PI - delta)
}

/**
 * Глубина выреза в направлении angle, см. У V-выреза края прямые (глубина падает линейно
 * к плечам), у круглого — дуга (косинус).
 */
export function necklineDrop(cut: NecklineCut, angle: number): number {
  const share = angleFromFront(angle) / cut.halfAngle
  if (share >= 1) return 0
  return cut.kind === 'v'
    ? cut.depthCm * (1 - share)
    : cut.depthCm * Math.cos((share * Math.PI) / 2)
}

/** Вектор вершины. */
function at(array: Float32Array, vertex: number): [number, number, number] {
  return [
    array[vertex * 3] as number,
    array[vertex * 3 + 1] as number,
    array[vertex * 3 + 2] as number,
  ]
}

/** Угол столбца в плане по кольцу горловины. */
function columnAngle(positions: Float32Array, row: number, columns: number, column: number) {
  let x = 0
  let z = 0
  for (let k = 0; k < columns - 1; k += 1) {
    x += positions[(row * columns + k) * 3] as number
    z += positions[(row * columns + k) * 3 + 2] as number
  }
  const [px, , pz] = at(positions, row * columns + column)
  return Math.atan2(pz - z / (columns - 1), px - x / (columns - 1))
}

/** Точка исходной поверхности столбца на расстоянии distance вниз от края горловины. */
function pointBelowEdge(
  source: Float32Array,
  paths: Float32Array,
  layout: { columns: number; firstRow: number; lastRow: number },
  column: number,
  distance: number,
): number[] {
  const { columns, firstRow, lastRow } = layout
  const top = paths[lastRow * columns + column] as number
  for (let row = lastRow - 1; row >= firstRow; row -= 1) {
    const reach = top - (paths[row * columns + column] as number)
    if (reach < distance && row > firstRow) continue
    const previous = top - (paths[(row + 1) * columns + column] as number)
    const t = Math.min(Math.max((distance - previous) / (reach - previous || 1), 0), 1)
    const a = at(source, (row + 1) * columns + column)
    const b = at(source, row * columns + column)
    return a.map((value, axis) => value + (b[axis]! - value) * t)
  }
  return at(source, firstRow * columns + column)
}

/**
 * Туловищная деталь с вырезом cut: край горловины спереди опущен по поверхности, вершины
 * столбца в зоне NECK_ZONE_CM сжаты вниз, кольца подгиба над краем сдвинуты вместе с ним.
 */
export function cutNeckline(mesh: MeshData, cut: NecklineCut): MeshData {
  const layout = mesh.layout
  if (!layout || !layout.openTop) return mesh
  const { rows, columns, firstRow, lastRow } = layout
  const paths = columnPaths(mesh)
  const source = mesh.positions
  const positions = source.slice()
  for (let column = 0; column < columns; column += 1) {
    const angle = columnAngle(source, lastRow, columns, column % (columns - 1))
    const drop = necklineDrop(cut, angle)
    if (drop <= 0) continue
    const top = paths[lastRow * columns + column] as number
    for (let row = lastRow; row >= firstRow; row -= 1) {
      const distance = top - (paths[row * columns + column] as number)
      if (distance >= NECK_ZONE_CM) break
      const target = drop + (distance * (NECK_ZONE_CM - drop)) / NECK_ZONE_CM
      positions.set(
        pointBelowEdge(source, paths, layout, column, target),
        (row * columns + column) * 3,
      )
    }
    // Подгиб (кольца над краем) едет вместе с краем.
    const edge = lastRow * columns + column
    const shift = [0, 1, 2].map((axis) => positions[edge * 3 + axis]! - source[edge * 3 + axis]!)
    for (let row = lastRow + 1; row < rows; row += 1)
      for (let axis = 0; axis < 3; axis += 1)
        positions[(row * columns + column) * 3 + axis] =
          source[(row * columns + column) * 3 + axis]! + shift[axis]!
  }
  const normals = mesh.normals.slice()
  const raw = gridNormals(Array.from(positions.subarray(0, rows * columns * 3)), rows, columns - 1)
  normals.set(smoothNormalsVertically(raw, rows, columns, undefined, partRows(layout)))
  return { ...mesh, positions, normals }
}
