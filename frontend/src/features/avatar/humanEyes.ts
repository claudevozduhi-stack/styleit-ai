// Глаза подогнанного тела: центр глазного яблока, направление взгляда и радиус.
// Центры и точки взгляда — суставы MakeHuman (joint-l-eye, joint-l-eye-target), они
// двигаются вместе с морфами и масштабом. Радиус — доля расстояния между глазами из файла
// модели. Чистые функции без three.js.
import { jointPosition, type HumanModel } from './humanModel'

type Vec3 = [number, number, number]

/** Положение одного глаза в координатах тела (см). */
export interface EyePlacement {
  center: Vec3
  /** Единичный вектор взгляда. */
  gaze: Vec3
  radius: number
}

/** Длина вектора. */
function length(vector: Vec3): number {
  return Math.hypot(vector[0], vector[1], vector[2])
}

/** Разность a − b. */
function minus(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

/**
 * Левый и правый глаз по вершинам после fitHuman. Если точка взгляда совпала с центром
 * (повреждённая модель), глаз смотрит вперёд (+z), а не в случайную сторону.
 */
export function eyePlacements(model: HumanModel, positions: Float32Array): EyePlacement[] {
  const centers = (['l', 'r'] as const).map(
    (side) => jointPosition(model, positions, `${side}-eye`) as Vec3,
  )
  const radius = model.eyeRadiusShare * length(minus(centers[0] as Vec3, centers[1] as Vec3))
  return (['l', 'r'] as const).map((side, index) => {
    const center = centers[index] as Vec3
    const toTarget = minus(jointPosition(model, positions, `${side}-eye-target`) as Vec3, center)
    const distance = length(toTarget)
    const gaze: Vec3 =
      distance > 1e-6
        ? [toTarget[0] / distance, toTarget[1] / distance, toTarget[2] / distance]
        : [0, 0, 1]
    return { center, gaze, radius }
  })
}
