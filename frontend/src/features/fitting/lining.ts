// Подкладка под прозрачной тканью: платье из тюля шьют на непрозрачной подкладке, а
// прозрачными остаются рукава и полоса у подола, где подкладка короче. Подкладка — та же
// сетка туловищной детали, сдвинутая внутрь на толщину ткани, без нижних колец.
import { partRows, type MeshData } from '../avatar/loft'
import { columnPaths } from './quilting'

/** Насколько подкладка глубже верхней ткани, см, и насколько она короче у подола. */
export const LINING_INSET_CM = 0.25
export const LINING_SHORT_CM = 9

/** Первое кольцо подкладки: средний путь от подола не меньше LINING_SHORT_CM. */
function liningStartRow(mesh: MeshData): number {
  const layout = mesh.layout as NonNullable<MeshData['layout']>
  const { columns, firstRow } = layout
  const { to } = partRows(layout)
  const paths = columnPaths(mesh)
  for (let row = firstRow; row <= to; row += 1) {
    let sum = 0
    for (let column = 0; column < columns - 1; column += 1)
      sum +=
        (paths[row * columns + column] as number) - (paths[firstRow * columns + column] as number)
    if (sum / (columns - 1) >= LINING_SHORT_CM) return row
  }
  return to
}

/**
 * Подкладка туловищной детали: вершины сдвинуты против нормали на LINING_INSET_CM,
 * остаются только четырёхугольники решётки выше LINING_SHORT_CM от подола и до верхнего
 * края. Свет подкладки полный (её видно снаружи сквозь ткань), поэтому доли света изнанки
 * нет. Деталь без открытого низа (не юбка и не платье) подкладки не получает: null.
 */
export function liningMesh(mesh: MeshData): MeshData | null {
  const layout = mesh.layout
  if (!layout || !layout.openBottom) return null
  const { columns } = layout
  const start = liningStartRow(mesh)
  const { to } = partRows(layout)
  if (start >= to) return null
  const positions = mesh.positions.slice()
  for (let index = 0; index < positions.length; index += 1)
    positions[index] =
      (positions[index] as number) - (mesh.normals[index] as number) * LINING_INSET_CM
  const indices: number[] = []
  for (let row = start; row < to; row += 1) {
    for (let column = 0; column < columns - 1; column += 1) {
      const a = row * columns + column
      const b = a + 1
      const c = a + columns
      const d = c + 1
      // Тот же обход, что у решётки детали: лицевая сторона смотрит наружу.
      indices.push(a, c, b, b, c, d)
    }
  }
  const lining: MeshData = { ...mesh, positions, indices: new Uint32Array(indices) }
  delete lining.cavity
  return lining
}
