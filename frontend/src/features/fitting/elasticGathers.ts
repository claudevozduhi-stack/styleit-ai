// Ткань, собранная резинкой: под широкой резинкой пояса и над трикотажной манжетой
// штанины ткань идёт мелкими неровными складками и чуть напускается. Меняет готовую сетку
// детали (после того как ткань отодвинута от тела): вершины сдвигаются только наружу,
// дно складок темнее, нормали пересчитываются. Без новых вершин.
import { gridNormals, smoothNormalsVertically } from '../avatar/loftGrid'
import { partRows, type MeshData } from '../avatar/loft'
import { columnPaths } from './quilting'
import { ramp } from './skirtShapes'

/** Сборки у края: какой край, ширина собранной полосы и затухание складок за ней, см. */
export interface ElasticBand {
  edge: 'top' | 'bottom'
  /** Сама резинка (пояс или манжета): складки мелкие, ткань плотно стянута. */
  bandCm: number
  /** За резинкой складки крупнее и затухают на этой длине. */
  fallCm: number
  /** Глубина складок за резинкой и напуск ткани над манжетой, см. */
  depthCm: number
  blouseCm: number
}

/** Пояс на резинке брюк. */
export const ELASTIC_WAIST: ElasticBand = {
  edge: 'top',
  bandCm: 4,
  fallCm: 7,
  depthCm: 0.45,
  blouseCm: 0.3,
}

/** Манжета штанины: над ней ткань напускается сильнее. */
export const ELASTIC_CUFF: ElasticBand = {
  edge: 'bottom',
  bandCm: 7,
  fallCm: 11,
  depthCm: 0.55,
  blouseCm: 1.1,
}

/** Глубина мелких складок на самой резинке, см, и насколько темнее дно складки. */
const BAND_RIPPLE_CM = 0.12
const FOLD_SHADE = 0.3
/** Сколько столбцов сетки приходится на одну складку: меньше — ступеньки. */
const COLUMNS_PER_FOLD = 3

/**
 * Волна складок по окружности: доля 0..1 (1 — гребень). Фаза сбита гармониками угла
 * (целыми, чтобы окружность замыкалась), поэтому складки разной ширины.
 */
export function foldWave(angle: number, folds: number): number {
  const phase = folds * angle + 1.1 * Math.sin(3 * angle + 0.7) + 0.6 * Math.sin(7 * angle + 2.1)
  return 0.5 + 0.5 * Math.sin(phase)
}

/** Сдвиг наружу и доля света на расстоянии distance от края для доли волны fold. */
export function elasticShape(
  band: ElasticBand,
  distance: number,
  fold: number,
): { push: number; shade: number } {
  if (distance < 0 || distance > band.bandCm + band.fallCm) return { push: 0, shade: 1 }
  if (distance <= band.bandCm) {
    // На резинке — мелкая рябь, ткань стянута.
    return { push: BAND_RIPPLE_CM * fold, shade: 1 - FOLD_SHADE * 0.4 * (1 - fold) }
  }
  const beyond = distance - band.bandCm
  // Складки выходят из-под резинки сразу глубокими и затухают; напуск — горбом.
  const envelope = 1 - ramp(beyond, band.fallCm)
  const blouse = band.blouseCm * Math.sin(Math.PI * Math.min(beyond / band.fallCm, 1))
  return {
    push: blouse + band.depthCm * envelope * fold,
    shade: 1 - FOLD_SHADE * envelope * (1 - fold),
  }
}

/** Деталь со сборками у края band: пояс на резинке или низ штанины над манжетой. */
export function gatherAtEdge(mesh: MeshData, band: ElasticBand): MeshData {
  const layout = mesh.layout
  const open = band.edge === 'top' ? layout?.openTop : layout?.openBottom
  if (!layout || !open) return mesh
  const { rows, columns, firstRow, lastRow } = layout
  const paths = columnPaths(mesh)
  const folds = Math.max(4, Math.round((columns - 1) / COLUMNS_PER_FOLD))
  const edgeRow = band.edge === 'top' ? lastRow : firstRow
  const positions = mesh.positions.slice()
  const colors = mesh.colors.slice()
  const { from, to } = partRows(layout)
  for (let row = from; row <= to; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const vertex = row * columns + column
      const distance = Math.abs(
        (paths[vertex] as number) - (paths[edgeRow * columns + column] as number),
      )
      const angle = (2 * Math.PI * (column % (columns - 1))) / (columns - 1)
      const { push, shade } = elasticShape(band, distance, foldWave(angle, folds))
      if (push === 0 && shade === 1) continue
      for (let axis = 0; axis < 3; axis += 1) {
        const index = vertex * 3 + axis
        positions[index] = (positions[index] as number) + (mesh.normals[index] as number) * push
        colors[index] = (colors[index] as number) * shade
      }
    }
  }
  const normals = mesh.normals.slice()
  const raw = gridNormals(Array.from(positions.subarray(0, rows * columns * 3)), rows, columns - 1)
  normals.set(smoothNormalsVertically(raw, rows, columns, undefined, partRows(layout)))
  return { ...mesh, positions, colors, normals }
}
