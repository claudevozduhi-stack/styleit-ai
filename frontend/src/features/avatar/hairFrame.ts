// Система координат головы для причёски: центр черепа, уровень глаз и масштаб лица, а
// также линия роста волос (нижняя граница волос по кругу головы). Всё считается по
// вершинам подогнанного тела MakeHuman, поэтому причёска следует за любыми мерками.
// Чистые функции без three.js.
import { jointPosition, PART, type HumanModel } from './humanModel'

export type Vec3 = [number, number, number]

/** Расстояние между центрами глаз взрослого (см): при нём таблицы ниже даны «как есть». */
export const REFERENCE_EYE_GAP_CM = 6

/** Голова подогнанного тела. */
export interface HeadFrame {
  /** Центр черепа (см): ось, вокруг которой меряется азимут. */
  center: Vec3
  /** Высота центров глаз (см). */
  eyeY: number
  /** Масштаб головы: расстояние между глазами / REFERENCE_EYE_GAP_CM. */
  scale: number
  /** Макушка (самая высокая точка головы, см). */
  topY: number
}

/** Голова по вершинам тела (positions — после fitHuman, с центрами суставов). */
export function headFrame(model: HumanModel, positions: Float32Array): HeadFrame {
  const left = jointPosition(model, positions, 'l-eye')
  const right = jointPosition(model, positions, 'r-eye')
  const eyeY = (left[1] + right[1]) / 2
  const scale = Math.hypot(left[0] - right[0], left[2] - right[2]) / REFERENCE_EYE_GAP_CM
  // Черепная коробка — вершины головы выше глаз: по ним передний и задний край черепа.
  let front = -Infinity
  let back = Infinity
  let topY = -Infinity
  for (let vertex = 0; vertex < model.vertexCount; vertex += 1) {
    if (model.parts[vertex] !== PART.head) continue
    const y = positions[vertex * 3 + 1] as number
    const z = positions[vertex * 3 + 2] as number
    topY = Math.max(topY, y)
    if (y < eyeY + 2 * scale) continue
    front = Math.max(front, z)
    back = Math.min(back, z)
  }
  return { center: [0, eyeY + scale, (front + back) / 2], eyeY, scale, topY }
}

/** Азимут точки вокруг вертикальной оси головы (рад): 0 — лицо, ±π — затылок. */
export function headAzimuth(frame: HeadFrame, x: number, z: number): number {
  return Math.atan2(x - frame.center[0], z - frame.center[2])
}

/**
 * Линия роста волос: азимут (градусы, от лица) → высота над уровнем глаз (см при
 * масштабе 1). Лоб, виски, бакенбарды перед ухом, дуга над ухом, затылок.
 */
const HAIRLINE_KNOTS: ReadonlyArray<readonly [number, number]> = [
  [0, 6.6],
  [28, 6.3],
  [52, 4.6],
  [68, 2.6],
  [76, -0.6],
  [82, -2.2],
  [85, 1.2],
  [90, 2.4],
  [100, 2.4],
  [106, 0.6],
  [110, -3],
  [118, -5.6],
  [132, -7.6],
  [155, -8.8],
  [180, -9.4],
]

/** Высота линии роста волос (см) на азимуте azimuth (рад) для головы frame. */
export function hairlineY(frame: HeadFrame, azimuth: number): number {
  const degrees = Math.min(Math.abs(azimuth) * (180 / Math.PI), 180)
  let index = 1
  while (
    index < HAIRLINE_KNOTS.length - 1 &&
    (HAIRLINE_KNOTS[index] as [number, number])[0] < degrees
  ) {
    index += 1
  }
  const [fromDeg, fromY] = HAIRLINE_KNOTS[index - 1] as [number, number]
  const [toDeg, toY] = HAIRLINE_KNOTS[index] as [number, number]
  const share = Math.min(Math.max((degrees - fromDeg) / (toDeg - fromDeg), 0), 1)
  // Плавный переход между узлами: линия без изломов.
  const smooth = share * share * (3 - 2 * share)
  return frame.eyeY + (fromY + (toY - fromY) * smooth) * frame.scale
}

/** Насколько точка выше линии роста волос (см); минус — ниже, на коже лица или шеи. */
export function aboveHairline(frame: HeadFrame, point: Readonly<Vec3>): number {
  return point[1] - hairlineY(frame, headAzimuth(frame, point[0], point[2]))
}
