// Форма стопы для обуви: ось стопы на полу и её поперечные сечения от пятки до носка
// по вершинам ноги подогнанного тела. Чистые функции без three.js; координаты в сантиметрах.
import type { BodySurface } from '../avatar/sections'

/** Точка в пространстве, см. */
export type Vec3 = [number, number, number]

/** Число сечений вдоль стопы. */
const STATIONS = 28
/** Запас носка перед пальцами и за пяткой, см. */
const TOE_ROOM_CM = 1.4
const HEEL_ROOM_CM = 0.6

/** Ось стопы на полу: начало, направление вперёд (к пальцам) и вбок, всё в плоскости xz. */
export interface FootAxis {
  originX: number
  originZ: number
  forwardX: number
  forwardZ: number
}

/** Вершины ноги одной стороны ниже высоты limitY. */
export function footVertices(surface: BodySurface, part: number, limitY: number): Vec3[] {
  const result: Vec3[] = []
  for (let vertex = 0; vertex < surface.count; vertex += 1) {
    if (surface.parts[vertex] !== part) continue
    const y = surface.positions[vertex * 3 + 1] as number
    if (y > limitY) continue
    result.push([
      surface.positions[vertex * 3] as number,
      y,
      surface.positions[vertex * 3 + 2] as number,
    ])
  }
  return result
}

/**
 * Ось стопы: главное направление точек подошвенной части на плоскости xz (метод главных
 * компонент для матрицы 2×2). Направление вперёд — к +z, куда смотрит манекен.
 */
export function footAxis(points: readonly Vec3[]): FootAxis {
  const count = Math.max(points.length, 1)
  const originX = points.reduce((sum, point) => sum + point[0], 0) / count
  const originZ = points.reduce((sum, point) => sum + point[2], 0) / count
  let xx = 0
  let xz = 0
  let zz = 0
  for (const [x, , z] of points) {
    xx += (x - originX) ** 2
    xz += (x - originX) * (z - originZ)
    zz += (z - originZ) ** 2
  }
  // Угол главной оси симметричной матрицы [[xx, xz], [xz, zz]].
  const angle = 0.5 * Math.atan2(2 * xz, xx - zz)
  let forwardX = Math.cos(angle)
  let forwardZ = Math.sin(angle)
  if (forwardZ < 0) {
    forwardX = -forwardX
    forwardZ = -forwardZ
  }
  return { originX, originZ, forwardX, forwardZ }
}

/** Поперечное сечение стопы на станции: края по ширине и верх, см. */
export interface FootStation {
  /** Положение станции вдоль оси, см от начала оси. */
  along: number
  left: number
  right: number
  top: number
}

/**
 * Сечения стопы от пятки до носка. Станции за пределами стопы (запас носка и пятки) берут
 * ширину и высоту ближайшей станции со стопой. Края сглаживаются по соседям, чтобы
 * оболочка не повторяла каждый палец.
 */
export function footStations(points: readonly Vec3[], axis: FootAxis): FootStation[] {
  const local = points.map(([x, y, z]) => {
    const dx = x - axis.originX
    const dz = z - axis.originZ
    return {
      along: dx * axis.forwardX + dz * axis.forwardZ,
      side: dx * axis.forwardZ - dz * axis.forwardX,
      y,
    }
  })
  const back = Math.min(...local.map((point) => point.along)) - HEEL_ROOM_CM
  const front = Math.max(...local.map((point) => point.along)) + TOE_ROOM_CM
  const step = (front - back) / (STATIONS - 1)
  const raw = Array.from({ length: STATIONS }, (_, index) => {
    const along = back + index * step
    const band = local.filter((point) => Math.abs(point.along - along) <= step)
    if (band.length === 0) return null
    return {
      along,
      left: Math.min(...band.map((point) => point.side)),
      right: Math.max(...band.map((point) => point.side)),
      top: Math.max(...band.map((point) => point.y)),
    }
  })
  const filled = raw.map((station, index) => {
    if (station) return station
    const nearest = nearestStation(raw, index)
    return { ...nearest, along: back + index * step }
  })
  const smoothed = filled.map((station, index) => {
    const neighbours = [filled[index - 1], station, filled[index + 1]].filter(
      (item): item is FootStation => item !== undefined,
    )
    const average = (key: 'left' | 'right' | 'top') =>
      neighbours.reduce((sum, item) => sum + item[key], 0) / neighbours.length
    return {
      along: station.along,
      left: average('left'),
      right: average('right'),
      top: average('top'),
    }
  })
  return widenForefoot(smoothed)
}

/** Ширина носка в долях ширины стопы по косточкам: пальцы помещаются в просторный нос. */
export const TOE_BOX_SHARE = 0.92

/**
 * Перед стопой от косточек (самое широкое место) до носка: пальцы сужаются к большому
 * пальцу, а носок обуви остаётся широким и скругляется только у самого конца.
 */
function widenForefoot(stations: FootStation[]): FootStation[] {
  const widths = stations.map((station) => station.right - station.left)
  const widest = widths.indexOf(Math.max(...widths))
  const ball = stations[widest]
  if (!ball) return stations
  const minimum = (ball.right - ball.left) * TOE_BOX_SHARE
  return stations.map((station, index) => {
    const width = station.right - station.left
    if (index <= widest || width >= minimum) return station
    const middle = (station.left + station.right) / 2
    return { ...station, left: middle - minimum / 2, right: middle + minimum / 2 }
  })
}

/** Ближайшая станция со стопой. */
function nearestStation(stations: ReadonlyArray<FootStation | null>, index: number): FootStation {
  for (let distance = 1; distance < stations.length; distance += 1) {
    const found = stations[index - distance] ?? stations[index + distance]
    if (found) return found
  }
  throw new RangeError('У стопы нет вершин: обувь построить нельзя')
}
