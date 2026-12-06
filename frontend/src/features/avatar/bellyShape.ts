// Плоский живот: передний профиль туловища между лобком и рёбрами не выходит вперёд дальше
// прямой между ними. Обхват талии потом всё равно подгоняется под мерку, поэтому объём уходит
// в бока и спину, а не в «пузо».
import { PART, type HumanModel } from './humanModel'

/** Нижний край живота (над лобком) и верхний (под рёбрами), доли роста. */
const BELLY_FROM_SHARE = 0.52
const BELLY_TO_SHARE = 0.71
/** Шаг профиля по высоте, см. */
const BIN_CM = 1
/** Полуширина полосы по центру тела, по которой меряется передний профиль, см. */
const CENTER_HALF_WIDTH_CM = 6
/** Допустимый выступ над прямой, см: лёгкая естественная выпуклость низа живота остаётся. */
const TOLERANCE_CM = 0.3

/** Передний и задний край туловища в полосе по центру на каждом шаге высоты. */
interface TorsoProfile {
  front: number[]
  back: number[]
}

/** Номер шага профиля для высоты y (может выйти за пределы массива). */
function binOf(y: number, fromY: number): number {
  return Math.round((y - fromY) / BIN_CM)
}

/** Меряет передний и задний край туловища по центральной полосе в диапазоне высот. */
function torsoProfile(
  model: HumanModel,
  positions: Float32Array,
  fromY: number,
  bins: number,
): TorsoProfile {
  const front = new Array<number>(bins).fill(-Infinity)
  const back = new Array<number>(bins).fill(Infinity)
  for (let vertex = 0; vertex < model.vertexCount; vertex += 1) {
    if (model.parts[vertex] !== PART.torso) continue
    const x = positions[vertex * 3] as number
    if (Math.abs(x) > CENTER_HALF_WIDTH_CM) continue
    const bin = binOf(positions[vertex * 3 + 1] as number, fromY)
    if (bin < 0 || bin >= bins) continue
    const z = positions[vertex * 3 + 2] as number
    front[bin] = Math.max(front[bin] as number, z)
    back[bin] = Math.min(back[bin] as number, z)
  }
  return { front, back }
}

/**
 * Заполняет пустые шаги профиля (между ногами или в редких местах сетки) соседними
 * значениями, чтобы прямая и выступ считались по непрерывной линии.
 */
export function fillGaps(values: number[]): number[] {
  const known = values.map((value, index) => (Number.isFinite(value) ? index : -1))
  const indices = known.filter((index) => index >= 0)
  if (indices.length === 0) return values
  return values.map((value, index) => {
    if (Number.isFinite(value)) return value
    const below = indices.filter((knownIndex) => knownIndex < index).pop()
    const above = indices.find((knownIndex) => knownIndex > index)
    if (below === undefined) return values[above as number] as number
    if (above === undefined) return values[below] as number
    const share = (index - below) / (above - below)
    return (values[below] as number) * (1 - share) + (values[above] as number) * share
  })
}

/**
 * Выступ живота на каждом шаге: насколько передний край выходит за прямую между нижним и
 * верхним краем полосы (за вычетом допуска). На концах полосы выступ нулевой.
 */
export function bellyExcess(front: readonly number[], tolerance = TOLERANCE_CM): number[] {
  const last = front.length - 1
  const start = front[0] as number
  const end = front[last] as number
  return front.map((value, index) => {
    const line = start + ((end - start) * index) / last
    return Math.max(value - line - tolerance, 0)
  })
}

/**
 * Убирает живот: вершины передней половины туловища в полосе живота сдвигаются назад на
 * выступ над прямой. Сдвиг тем больше, чем ближе вершина к переднему краю (квадрат доли
 * глубины), поэтому бока и спина не меняются, а переход к ним плавный.
 */
export function flattenBelly(model: HumanModel, positions: Float32Array, heightCm: number): void {
  const fromY = BELLY_FROM_SHARE * heightCm
  const bins = binOf(BELLY_TO_SHARE * heightCm, fromY) + 1
  const profile = torsoProfile(model, positions, fromY, bins)
  const front = fillGaps(profile.front)
  const back = fillGaps(profile.back)
  const excess = bellyExcess(front)
  for (let vertex = 0; vertex < model.vertexCount; vertex += 1) {
    if (model.parts[vertex] !== PART.torso) continue
    const y = positions[vertex * 3 + 1] as number
    const position = (y - fromY) / BIN_CM
    if (position <= 0 || position >= bins - 1) continue
    // Выступ между шагами профиля — линейно, чтобы на поверхности не было ступенек.
    const lower = Math.floor(position)
    const share = position - lower
    const shift = (excess[lower] as number) * (1 - share) + (excess[lower + 1] as number) * share
    if (shift <= 0) continue
    const frontZ = (front[lower] as number) * (1 - share) + (front[lower + 1] as number) * share
    const backZ = (back[lower] as number) * (1 - share) + (back[lower + 1] as number) * share
    const middle = (frontZ + backZ) / 2
    const z = positions[vertex * 3 + 2] as number
    const depth = Math.min(Math.max((z - middle) / (frontZ - middle), 0), 1)
    positions[vertex * 3 + 2] = z - shift * depth * depth
  }
}
