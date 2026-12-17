// Капюшон и воротники поверх горловины: опущенный капюшон худи, отложной воротник рубашки,
// воротник-стойка куртки, воротник и лацканы пиджака. Детали строятся по уже готовой сетке
// туловища вещи (после отодвигания от тела), поэтому лежат на ткани, а не проходят сквозь
// неё. Формы общие, без узнаваемого дизайна марок. Чистые функции без three.js.
import type { MeshData, Rgb } from '../avatar/loft'
import type { ClothingCategory as Category } from '../../types/catalog'
import { gridMesh } from './collarGrid'
import { HIGH_COLLAR_TITLE, isCardigan } from './neckline'
import type { GarmentPart } from './garment'
import type { Vec3 } from './surfacePath'
import { POLO_TITLE } from './titleDetails'
import { distanceFromAxis, surfacePoint, torsoRings, type SurfaceRing } from './torsoSurface'

/** Вид детали у горловины. */
export type CollarKind = 'hood' | 'shirt' | 'stand' | 'mock' | 'lapels' | 'none'

const FRONT = Math.PI / 2

/**
 * Трикотаж без капюшона: джемпер, свитер, кардиган, вязаный жакет, свитшот и толстовка
 * (в каталоге Mango капюшон у толстовки всегда назван словом «капюшон»).
 */
const KNITWEAR =
  /джемпер|свитер|пуловер|кардиган|жакет|свитшот|толстовк|кофт|sweater|jumper|cardigan|sweatshirt/i

/** Деталь у горловины трикотажного верха (категория «худи»). */
function knitCollarFor(title: string): CollarKind {
  if (/капюш|худи|hood/i.test(title)) return 'hood'
  if (/лацкан/i.test(title)) return 'lapels'
  // Высокий воротник с застёжкой (кардиган, молния) — стойка с разрезом спереди.
  if (HIGH_COLLAR_TITLE.test(title)) {
    return isCardigan('hoodie', title) || /молни|zip/i.test(title) ? 'stand' : 'mock'
  }
  if (/стойк/i.test(title)) return 'stand'
  if (/отложн/i.test(title) || POLO_TITLE.test(title)) return 'shirt'
  // Кардиган застёгивается ниже горловины: вырез без воротника.
  if (isCardigan('hoodie', title)) return 'none'
  // Молния до горловины (свитшот, джемпер, толстовка) поднимается невысокой стойкой.
  if (/молни|zip/i.test(title)) return 'stand'
  if (/куртк/i.test(title)) return 'stand'
  return KNITWEAR.test(title) ? 'none' : 'hood'
}

/** Деталь у горловины куртки, пиджака или пальто. */
function jacketCollarFor(title: string): CollarKind {
  if (/капюш|hood/i.test(title)) return 'hood'
  if (/стойк|воронк/i.test(title) || HIGH_COLLAR_TITLE.test(title)) return 'stand'
  if (/рубашечн/i.test(title)) return 'shirt'
  if (/жакет|пиджак|блейзер|blazer/i.test(title)) return 'lapels'
  // Пальто и тренч без других слов о воротнике — с отложным воротником и лацканами.
  if (/пальто|тренч|coat|trench/i.test(title)) return 'lapels'
  // Пуховики, стёганые куртки, ветровки и бомберы застёгиваются под горло стойкой;
  // остальные куртки (кожаные, джинсовые, рубашечного кроя) — с отложным воротником.
  return /пухов|стёган|стеган|ветровк|анорак|бомбер|утепл|парк/i.test(title) ? 'stand' : 'shirt'
}

/** Вид детали у горловины по категории и названию товара. */
export function collarKindFor(category: Category, title = ''): CollarKind {
  if (category === 'hoodie') return knitCollarFor(title)
  if (category === 'jacket') return jacketCollarFor(title)
  if (category === 'shirt') return /стойк/i.test(title) ? 'stand' : 'shirt'
  // Футболка «с высоким воротником», водолазка — сплошная трикотажная стойка по шее;
  // поло — отложной воротник над короткой планкой.
  if (category === 'tshirt') {
    if (HIGH_COLLAR_TITLE.test(title) || /стойк/i.test(title)) return 'mock'
    return POLO_TITLE.test(title) ? 'shirt' : 'none'
  }
  return 'none'
}

/** Горизонтальное направление от оси горловины в сторону angle. */
function radial(angle: number): Vec3 {
  return [Math.cos(angle), 0, Math.sin(angle)]
}

/** Цвет ткани у горловины в направлении angle. */
function neckColor(rings: SurfaceRing[], angle: number): Rgb {
  const top = rings[rings.length - 1] as SurfaceRing
  const index = Math.round(((((angle / (2 * Math.PI)) % 1) + 1) % 1) * top.colors.length)
  return top.colors[index % top.colors.length] as Rgb
}

/** Точка на горловине, отодвинутая от оси на out и поднятая на up (см). */
function neckOffset(rings: SurfaceRing[], angle: number, out: number, up: number): Vec3 {
  const top = rings[rings.length - 1] as SurfaceRing
  return surfacePoint(rings, top.y + up, angle, out)
}

/** Углы детали вокруг шеи: от левого края переда через спину к правому, без зазора спереди. */
function aroundNeck(columns: number, frontGap: number): number[] {
  return Array.from(
    { length: columns },
    (_, column) => FRONT + frontGap + (column / (columns - 1)) * (2 * Math.PI - 2 * frontGap),
  )
}

/** Угол от середины переда, 0..π. */
function angleFromFront(angle: number): number {
  const delta = (((angle - FRONT) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)
  return Math.min(delta, 2 * Math.PI - delta)
}

/** Насколько направление смотрит назад: 1 — прямо в спину, 0 — вперёд. */
function backShare(angle: number): number {
  return 0.5 * (1 - Math.sin(angle))
}

/** Сетка детали из профилей: для каждого угла — точки от шва к краю. */
function profileMesh(
  rings: SurfaceRing[],
  angles: number[],
  profile: (angle: number, column: number) => Vec3[],
): MeshData {
  const columns = angles.map((angle, column) => profile(angle, column))
  const rows = columns[0]?.length ?? 0
  const points = Array.from({ length: rows }, (_, row) => columns.map((line) => line[row] as Vec3))
  return gridMesh({
    points,
    color: (_, column) => neckColor(rings, angles[column] as number),
    outward: (_, column) => radial(angles[column] as number),
  })
}

/** Опущенный капюшон: валик вокруг шеи и полотнище, лежащее на спине до лопаток. */
const HOOD = { rollRadius: 2.2, rollUp: 3.5, frontGap: 0.35, backDrop: 20, sideDrop: 2, puff: 1.8 }
const HOOD_ROLL_ROWS = 8
const HOOD_HANG_ROWS = 14
const GAP_CM = 0.5

/** Профиль капюшона в направлении angle: вверх от шва, через валик и вниз по спине. */
function hoodProfile(rings: SurfaceRing[], angle: number): Vec3[] {
  const top = rings[rings.length - 1] as SurfaceRing
  const back = backShare(angle) ** 1.3
  const drop = HOOD.sideDrop + HOOD.backDrop * back
  const roll = Array.from({ length: HOOD_ROLL_ROWS }, (_, index) => {
    const theta = (index / (HOOD_ROLL_ROWS - 1)) * Math.PI
    const out = HOOD.rollRadius * (1 - Math.cos(theta))
    return neckOffset(rings, angle, out, HOOD.rollUp * Math.sin(theta))
  })
  const rollOut = 2 * HOOD.rollRadius
  const hang = Array.from({ length: HOOD_HANG_ROWS }, (_, index) => {
    const share = (index + 1) / HOOD_HANG_ROWS
    const y = top.y - drop * share
    // Полотнище лежит на ткани вещи и чуть вздувается посередине: в нём два слоя и воздух.
    const puff = HOOD.puff * back * Math.sin(Math.PI * share)
    const lying = surfacePoint(rings, y, angle, GAP_CM + puff)
    // У шеи, где спина ещё не шире валика, полотнище спускается от валика отвесно.
    const hanging = neckOffset(rings, angle, rollOut * (1 - share), -drop * share)
    return distanceFromAxis(rings, lying) > distanceFromAxis(rings, hanging) ? lying : hanging
  })
  return [...roll, ...hang]
}

/** Отложной воротник: стойка по шее, сгиб и отлёт вниз; у пиджака — шире. */
interface TurnDownCollar {
  standCm: number
  leafCm: number
  /** Удлинение уголков спереди, см. */
  pointCm: number
  frontGap: number
  /** Насколько отлёт отходит от шеи на каждый сантиметр своей длины, см. */
  spread: number
}

/**
 * Воротник рубашки: невысокая стойка и отлёт, прилегающий к плечам. Верхняя пуговица
 * расстёгнута, поэтому спереди между уголками зазор. Высокая стойка с широко
 * отходящим отлётом окружала шею сзади и сбоку, как капюшон.
 */
const SHIRT_COLLAR: TurnDownCollar = {
  standCm: 2.4,
  leafCm: 3.6,
  pointCm: 2.6,
  frontGap: 0.3,
  spread: 0.28,
}
const BLAZER_COLLAR: TurnDownCollar = {
  standCm: 2.5,
  leafCm: 5,
  pointCm: 1,
  frontGap: 0.55,
  spread: 0.45,
}
const COLLAR_ROWS = 6

/** Профиль отложного воротника: вверх по стойке, сгиб и вниз отлётом поверх стойки. */
function turnDownProfile(rings: SurfaceRing[], angle: number, collar: TurnDownCollar): Vec3[] {
  // Близость к переду: 1 — у середины переда, 0 — дальше 0,9 рад (там уголков нет).
  const front = Math.max(0, 1 - angleFromFront(angle) / 0.9)
  const leaf = collar.leafCm + collar.pointCm * front * front
  const stand = Array.from({ length: COLLAR_ROWS }, (_, index) => {
    const share = index / (COLLAR_ROWS - 1)
    return neckOffset(rings, angle, -0.25 * share, collar.standCm * share)
  })
  const fold = neckOffset(rings, angle, 0.45, collar.standCm + 0.35)
  const turned = Array.from({ length: COLLAR_ROWS }, (_, index) => {
    const share = (index + 1) / COLLAR_ROWS
    const up = collar.standCm - leaf * share * 0.93
    const free = neckOffset(rings, angle, 0.7 + leaf * share * collar.spread, up)
    // Ниже горловины отлёт ложится на ткань вещи, а не уходит в неё.
    const lying = surfacePoint(rings, free[1], angle, 0.3)
    return distanceFromAxis(rings, lying) > distanceFromAxis(rings, free) ? lying : free
  })
  return [...stand, fold, ...turned]
}

/** Воротник-стойка: полоса вверх по шее, чуть расходящаяся кверху. */
const STAND = { heightCm: 5.5, flare: 0.1, frontGap: 0.06 }

function standProfile(rings: SurfaceRing[], angle: number, stand = STAND): Vec3[] {
  return Array.from({ length: COLLAR_ROWS }, (_, index) => {
    const up = stand.heightCm * (index / (COLLAR_ROWS - 1))
    return neckOffset(rings, angle, 0.4 + stand.flare * up, up)
  })
}

/** Трикотажная стойка футболки: ниже, без разреза спереди, ближе к шее. */
const MOCK_NECK = { heightCm: 4, flare: 0.02, frontGap: 0 }

/** Размеры лацкана пиджака: ширина у шеи, сетка, где кончается (доля длины переда), подъём. */
const LAPEL = { widthCm: 7.5, rows: 10, columns: 6, buttonShare: 0.45, liftCm: 0.4, rollCm: 0.9 }

/** Насколько темнее сгиб лацкана у внутреннего края. */
const LAPEL_FOLD_SHADE = 0.72

/** Цвет, умноженный на долю света. */
function shade(color: Rgb, light: number): Rgb {
  return [color[0] * light, color[1] * light, color[2] * light]
}

/** Лацкан пиджака одной стороны: от шеи к первой пуговице, лежит на груди. */
function lapelMesh(rings: SurfaceRing[], side: 1 | -1): MeshData {
  const top = rings[rings.length - 1] as SurfaceRing
  const bottom = rings[0] as SurfaceRing
  const buttonY = top.y - (top.y - bottom.y) * LAPEL.buttonShare
  const points = Array.from({ length: LAPEL.rows }, (_, row) => {
    const share = row / (LAPEL.rows - 1)
    const y = top.y - 1 - (top.y - 1 - buttonY) * share
    const inner = FRONT - side * (0.5 * (1 - share) + 0.03)
    const radius = surfacePoint(rings, y, inner)
    const reach = Math.max(distanceFromAxis(rings, radius), 1)
    const width = LAPEL.widthCm * (1 - share) ** 0.8 + 0.3
    return Array.from({ length: LAPEL.columns }, (_, column) => {
      const across = column / (LAPEL.columns - 1)
      const angle = inner - side * ((across * width) / reach)
      // Лацкан отворачивается от груди: внешний край приподнят и отбрасывает тень.
      return surfacePoint(rings, y, angle, LAPEL.liftCm + LAPEL.rollCm * across)
    })
  })
  return gridMesh({
    points,
    // Сгиб лацкана у внутреннего края чуть темнее: там ткань уходит под отворот.
    color: (_, column) => shade(neckColor(rings, FRONT), column === 0 ? LAPEL_FOLD_SHADE : 1),
    outward: () => radial(FRONT),
  })
}

/** Сетки капюшона или воротника вещи по готовой сетке её туловища. */
export function collarMeshes(
  kind: CollarKind,
  parts: GarmentPart[],
  meshes: MeshData[],
): MeshData[] {
  const torsoIndex = parts.findIndex((part) => part.kind === 'torso')
  const torso = meshes[torsoIndex]
  if (kind === 'none' || !torso) return []
  const rings = torsoRings(torso)
  if (rings.length < 2) return []
  switch (kind) {
    case 'hood':
      return [
        profileMesh(rings, aroundNeck(48, HOOD.frontGap), (angle) => hoodProfile(rings, angle)),
      ]
    case 'shirt':
      return [
        profileMesh(rings, aroundNeck(40, SHIRT_COLLAR.frontGap), (angle) =>
          turnDownProfile(rings, angle, SHIRT_COLLAR),
        ),
      ]
    case 'stand':
      return [
        profileMesh(rings, aroundNeck(40, STAND.frontGap), (angle) => standProfile(rings, angle)),
      ]
    case 'mock':
      return [
        profileMesh(rings, aroundNeck(48, MOCK_NECK.frontGap), (angle) =>
          standProfile(rings, angle, MOCK_NECK),
        ),
      ]
    case 'lapels':
      return [
        profileMesh(rings, aroundNeck(40, BLAZER_COLLAR.frontGap), (angle) =>
          turnDownProfile(rings, angle, BLAZER_COLLAR),
        ),
        lapelMesh(rings, 1),
        lapelMesh(rings, -1),
      ]
  }
}
