// Подгиб изнутри: у настоящей вещи край ткани подвёрнут внутрь и прострочен, поэтому,
// заглянув под подол, в манжету или в горловину, видно полосу ткани лицевой стороной
// к телу, а выше неё — изнанку. Полоса строится по готовой (уже отодвинутой от тела)
// сетке детали: те же вершины у края, сдвинутые внутрь на толщину ткани.
import type { MeshData } from '../avatar/loft'
import type { GarmentPart, GarmentPartKind } from './garment'
import { insideLight, ringRadius } from './inside'

/** Ширина подгиба по краям, см: подол, низ рукава или штанины, горловина или пояс. */
export const HEM_DEPTH_CM: Record<'hem' | 'cuff' | 'neck', number> = {
  hem: 2.5,
  cuff: 2,
  neck: 1.8,
}

/** Подгиб какого края строится: снизу — подол и манжеты, сверху — горловина и пояс. */
type Edge = 'bottom' | 'top'

/** Ширина подгиба края детали вида kind; null — край не виден (пройма, шаговый шов). */
export function hemDepthFor(kind: GarmentPartKind, edge: Edge): number | null {
  if (edge === 'top') return kind === 'torso' ? HEM_DEPTH_CM.neck : null
  return kind === 'torso' ? HEM_DEPTH_CM.hem : HEM_DEPTH_CM.cuff
}

/** Номера колец решётки от края внутрь детали, пока средний путь не превысит depthCm. */
export function facingRows(mesh: MeshData, edge: Edge, depthCm: number): number[] {
  const layout = mesh.layout as NonNullable<MeshData['layout']>
  const { columns, firstRow, lastRow } = layout
  const step = edge === 'bottom' ? 1 : -1
  const start = edge === 'bottom' ? firstRow : lastRow
  const rows = [start]
  let path = 0
  for (let row = start + step; row >= firstRow && row <= lastRow; row += step) {
    path += rowStep(mesh, row - step, row, columns)
    rows.push(row)
    if (path >= depthCm) break
  }
  return rows
}

/** Знак ориентации треугольника относительно нормали: > 0 — лицом по нормали. */
function facesAlong(positions: number[], normals: number[], a: number, b: number, c: number) {
  const point = (index: number) => [0, 1, 2].map((axis) => positions[index * 3 + axis] as number)
  const [pa, pb, pc] = [point(a), point(b), point(c)] as [number[], number[], number[]]
  const u = [0, 1, 2].map((axis) => (pb[axis] as number) - (pa[axis] as number))
  const v = [0, 1, 2].map((axis) => (pc[axis] as number) - (pa[axis] as number))
  const cross = [
    (u[1] as number) * (v[2] as number) - (u[2] as number) * (v[1] as number),
    (u[2] as number) * (v[0] as number) - (u[0] as number) * (v[2] as number),
    (u[0] as number) * (v[1] as number) - (u[1] as number) * (v[0] as number),
  ]
  return cross.reduce((sum, value, axis) => sum + value * (normals[a * 3 + axis] as number), 0)
}

/**
 * Полоса подгиба у края edge: кольца rows детали, сдвинутые против нормали на толщину
 * ткани. Лицевая сторона полосы смотрит к телу (это лицо ткани, подвёрнутой внутрь),
 * свет на ней спадает вглубь от края, как на изнанке самой детали.
 */
export function edgeFacing(
  mesh: MeshData,
  edge: Edge,
  depthCm: number,
  thicknessCm: number,
): MeshData {
  const layout = mesh.layout as NonNullable<MeshData['layout']>
  const { columns } = layout
  const rows = facingRows(mesh, edge, depthCm)
  const radius = ringRadius(mesh.positions, rows[0] as number, columns)
  const positions: number[] = []
  const normals: number[] = []
  const colors: number[] = []
  const uvs: number[] = []
  const cavity: number[] = []
  let path = 0
  rows.forEach((row, index) => {
    if (index > 0) path += rowStep(mesh, rows[index - 1] as number, row, columns)
    const light = insideLight(path, radius)
    for (let column = 0; column < columns; column += 1) {
      const vertex = row * columns + column
      for (let axis = 0; axis < 3; axis += 1) {
        const normal = mesh.normals[vertex * 3 + axis] as number
        positions.push((mesh.positions[vertex * 3 + axis] as number) - normal * thicknessCm)
        normals.push(-normal)
        colors.push(mesh.colors[vertex * 3 + axis] as number)
      }
      uvs.push(mesh.uvs[vertex * 2] as number, mesh.uvs[vertex * 2 + 1] as number)
      cavity.push(light, light)
    }
  })
  const indices: number[] = []
  for (let index = 0; index < rows.length - 1; index += 1) {
    for (let column = 0; column < columns - 1; column += 1) {
      // Шлица открыта и изнутри: подгиб у подола в разрезе не строится.
      if (edge === 'bottom' && mesh.slit?.column === column) continue
      const current = index * columns + column
      const next = current + columns
      // Обход выбирается так, чтобы лицевая сторона смотрела по нормали полосы (к телу).
      if (facesAlong(positions, normals, current, next, current + 1) >= 0)
        indices.push(current, next, current + 1, current + 1, next, next + 1)
      else indices.push(current, current + 1, next, current + 1, next + 1, next)
    }
  }
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    colors: new Float32Array(colors),
    uvs: new Float32Array(uvs),
    indices: new Uint32Array(indices),
    cavity: new Float32Array(cavity),
  }
}

/** Средний путь между двумя кольцами решётки, см. */
function rowStep(mesh: MeshData, from: number, to: number, columns: number): number {
  let sum = 0
  for (let column = 0; column < columns - 1; column += 1) {
    const a = (from * columns + column) * 3
    const b = (to * columns + column) * 3
    sum += Math.hypot(
      (mesh.positions[a] as number) - (mesh.positions[b] as number),
      (mesh.positions[a + 1] as number) - (mesh.positions[b + 1] as number),
      (mesh.positions[a + 2] as number) - (mesh.positions[b + 2] as number),
    )
  }
  return sum / (columns - 1)
}

/** Подгибы всех видимых открытых краёв вещи: подол, манжеты, низ штанин, горловина, пояс. */
export function garmentFacings(meshes: MeshData[], parts: GarmentPart[]): MeshData[] {
  return meshes.flatMap((mesh, index) => {
    const part = parts[index]
    const layout = mesh.layout
    if (!part || !layout || part.edgeThickness <= 0) return []
    const edges: Edge[] = []
    if (layout.openBottom) edges.push('bottom')
    if (layout.openTop) edges.push('top')
    return edges.flatMap((edge) => {
      const depth = hemDepthFor(part.kind, edge)
      return depth === null ? [] : [edgeFacing(mesh, edge, depth, part.edgeThickness)]
    })
  })
}
