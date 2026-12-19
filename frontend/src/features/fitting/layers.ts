// Несколько вещей на манекене сразу: каждая следующая вещь надевается поверх предыдущих.
// Верхний слой расширяется там, где нижний слой иначе проступил бы сквозь ткань.
import type { SizeOption } from '../../types/analysis'
import type { ClothingCategory } from '../../types/catalog'
import { mixCreases, type LoftRing } from '../avatar/loft'
import { outlineRadii } from '../avatar/profile'
import { mixRadii } from '../avatar/sections'
import type { BodyModel } from '../avatar/sections'
import { ENCLOSE_SEGMENTS, convexRing, encloseRing, withRadii } from './enclose'
import { buildGarment, type ColorMode, type GarmentPart } from './garment'

/** Вещь одежды для сцены: категория, цвет и выбранный размер (обувь и аксессуары — отдельно). */
export interface SceneGarment {
  category: ClothingCategory
  colorHex: string
  option: SizeOption
  /** Название товара: по нему уточняется ткань (например, «кожаная куртка»). */
  title?: string
}

/** Зазор между слоями ткани, см: учитывает складки и подгибы краёв. */
export const LAYER_GAP_CM = 1

/** Полуоси кольца нижнего слоя на высоте y (линейно между кольцами); вне детали — null. */
export function innerRingAt(rings: LoftRing[], y: number): LoftRing | null {
  const sorted = [...rings].sort((first, second) => first.y - second.y)
  const first = sorted[0]
  const last = sorted[sorted.length - 1]
  if (!first || !last || y < first.y || y > last.y) return null
  const upperIndex = sorted.findIndex((ring) => ring.y >= y)
  const upper = sorted[upperIndex] as LoftRing
  const lower = sorted[Math.max(upperIndex - 1, 0)] as LoftRing
  const span = upper.y - lower.y
  const t = span > 0 ? (y - lower.y) / span : 0
  const mix = (from: number, to: number) => from + (to - from) * t
  return {
    ...lower,
    y,
    a: mix(lower.a, upper.a),
    b: mix(lower.b, upper.b),
    centerX: mix(lower.centerX, upper.centerX),
    centerZ: mix(lower.centerZ, upper.centerZ),
    foldDepth: Math.max(lower.foldDepth, upper.foldDepth),
    radii: mixRadii(lower.radii, upper.radii, t),
    creases: mixCreases(lower.creases, upper.creases, t),
  }
}

/**
 * Какие детали нижнего слоя закрывает деталь верхнего: туловище — туловище и штанины
 * (у длинной куртки), рукав — рукав той же стороны.
 */
function covers(outer: GarmentPart, inner: GarmentPart): boolean {
  if (outer.kind === 'torso') return inner.kind === 'torso' || inner.kind === 'leg'
  if (outer.kind !== 'sleeve' || inner.kind !== 'sleeve') return false
  const side = (part: GarmentPart) => Math.sign(part.rings[0]?.centerX ?? 0)
  return side(outer) === side(inner)
}

/** Насколько быстро по высоте сходит на нет расширение над нижним слоем, см на см. */
const LAYER_DRAPE_SLOPE = 0.15

/**
 * Расширение верхнего слоя над нижним (разница с исходным контуром) растекается по высоте:
 * не меньше расширения любого кольца минус LAYER_DRAPE_SLOPE на каждый сантиметр между ними.
 * Так ткань над поясом брюк или над штанинами спадает плавно, а не ступенькой, а форма
 * самой вещи (плечи, горловина) не меняется там, где под ней ничего нет.
 */
function spreadAlongHeight(original: LoftRing[], enclosed: LoftRing[]): LoftRing[] {
  const radii = (rings: LoftRing[]) => rings.map((ring) => outlineRadii(ring, ENCLOSE_SEGMENTS))
  const base = radii(original)
  const grown = radii(enclosed)
  const deltas = grown.map((ring, index) =>
    ring.map((radius, k) => radius - ((base[index] as number[])[k] as number)),
  )
  return enclosed.map((ring, index) => {
    const spread = (base[index] as number[]).map((radius, k) => {
      const delta = deltas.reduce(
        (best, other, otherIndex) =>
          Math.max(
            best,
            (other[k] as number) -
              LAYER_DRAPE_SLOPE * Math.abs((enclosed[otherIndex] as LoftRing).y - ring.y),
          ),
        0,
      )
      return radius + delta
    })
    return convexRing(withRadii(ring, spread))
  })
}

/** Сколько раз сглаживать контур верхнего слоя по высоте. */
const VERTICAL_PASSES = 3

/**
 * Сглаживает контуры колец по высоте (фильтр [1, 2, 1], крайние кольца не трогаются):
 * без этого на ткани видны поперечные полосы света на каждом сечении.
 */
function smoothVertically(rings: LoftRing[]): LoftRing[] {
  let current = rings.map((ring) => outlineRadii(ring, ENCLOSE_SEGMENTS))
  for (let pass = 0; pass < VERTICAL_PASSES; pass += 1) {
    const previous = current
    current = previous.map((radii, index) => {
      const below = previous[index - 1]
      const above = previous[index + 1]
      if (!below || !above) return radii
      return radii.map(
        (radius, k) => 0.25 * (below[k] as number) + 0.5 * radius + 0.25 * (above[k] as number),
      )
    })
  }
  return rings.map((ring, index) => withRadii(ring, current[index] as number[]))
}

/** Надевает деталь поверх всех деталей нижнего слоя, которые она закрывает. */
function layerPart(outer: GarmentPart, under: GarmentPart[], gapCm: number): GarmentPart {
  const covered = under.filter((inner) => covers(outer, inner))
  if (covered.length === 0) return outer
  const innerAt = (y: number) =>
    covered.flatMap((part) => {
      const innerRing = innerRingAt(part.rings, y)
      return innerRing ? [innerRing] : []
    })
  const rings = outer.rings.map((ring) => encloseRing(ring, innerAt(ring.y), gapCm))
  // Сглаженный по высоте контур снова охватывает нижний слой хотя бы с половиной зазора.
  return {
    ...outer,
    rings: smoothVertically(spreadAlongHeight(outer.rings, rings)).map((ring) =>
      encloseRing(ring, innerAt(ring.y), gapCm / 2),
    ),
  }
}

/** Надевает вещь поверх уже надетых деталей. */
export function layerOver(
  outer: GarmentPart[],
  under: GarmentPart[],
  gapCm = LAYER_GAP_CM,
): GarmentPart[] {
  return outer.map((part) => layerPart(part, under, gapCm))
}

/**
 * Строит весь образ на манекене. Вещи передаются снизу вверх по слоям
 * (низ или платье, затем верх, затем верхняя одежда). Возвращает детали каждой вещи.
 */
export function buildOutfit(
  body: BodyModel,
  garments: SceneGarment[],
  mode: ColorMode,
): GarmentPart[][] {
  const worn: GarmentPart[] = []
  return garments.map((garment) => {
    const parts = layerOver(
      buildGarment(body, garment.category, garment.option, garment.colorHex, mode, garment.title),
      worn,
    )
    worn.push(...parts)
    return parts
  })
}
