// Тесты веса ткани: подол тянется вниз сзади сильнее, низ брюк ложится на пятку,
// свободная спина висит отвесно, жёсткая ткань собирается в редкие складки.
import { describe, expect, it } from 'vitest'
import { testHumanModel as model } from '../../tests/humanModelFixture'
import type { SizeOption } from '../../types/analysis'
import type { ClothingCategory } from '../../types/catalog'
import { fitHuman } from '../avatar/humanFit'
import { humanBodyModel } from '../avatar/humanSections'
import { DEFAULT_LOFT, loftMesh, type LoftRing } from '../avatar/loft'
import { sagDrop } from '../avatar/loftGrid'
import {
  FABRIC_DRAPE,
  backHangSlopes,
  flareScaleFor,
  foldCountFor,
  hemDropCm,
  looseness,
} from './drape'
import { buildGarment, type GarmentPart, type GarmentPartKind } from './garment'
import { CREASE_SEGMENTS } from './wrinkles'

const body = humanBodyModel(
  model,
  fitHuman(model, {
    gender: 'female',
    heightCm: 168,
    weightKg: 60,
    chestCm: 92,
    waistCm: 72,
    hipsCm: 98,
  }),
)

/** Размер, у которого середина диапазона отстоит от мерок на shiftCm во всех зонах. */
function option(shiftCm: number): SizeOption {
  const zone = (name: 'chest' | 'waist' | 'hips', bodyCm: number) => ({
    zone: name,
    body_cm: bodyCm,
    size_min_cm: bodyCm + shiftCm - 3,
    size_max_cm: bodyCm + shiftCm + 3,
    excess_cm: 0,
    fit: 'good' as const,
  })
  return {
    size_label: 'M',
    size_order: 0,
    score: 0,
    zones: [zone('chest', 92), zone('waist', 72), zone('hips', 98)],
  }
}

function part(
  category: ClothingCategory,
  kind: GarmentPartKind,
  shiftCm = 6,
  title = '',
): GarmentPart {
  const parts = buildGarment(body, category, option(shiftCm), '#445566', 'product', title)
  const found = parts.find((each) => each.kind === kind)
  if (!found) throw new Error(`нет детали ${kind}`)
  return found
}

/** Нижнее кольцо детали. */
function lowest(rings: LoftRing[]): LoftRing {
  return rings.reduce((best, ring) => (ring.y < best.y ? ring : best))
}

/** Опускание кольца спереди (+Z) и сзади (−Z), см. */
function frontBack(ring: LoftRing): { front: number; back: number } {
  const sag = ring.sag ?? []
  return { front: sag[CREASE_SEGMENTS / 4] ?? 0, back: sag[(3 * CREASE_SEGMENTS) / 4] ?? 0 }
}

describe('подол под весом ткани', () => {
  it('у свободного худи подол опускается, сзади сильнее, чем спереди', () => {
    const torso = part('hoodie', 'torso', 10)
    const { front, back } = frontBack(lowest(torso.rings))
    expect(back).toBeGreaterThan(0.8)
    expect(back).toBeGreaterThan(front * 1.5)
    expect(front).toBeGreaterThan(0)
  })

  it('провисание сходит на нет выше подола, грудь и плечи ровные', () => {
    const torso = part('hoodie', 'torso', 10)
    const chest = torso.rings.filter((ring) => ring.y > body.landmarks.chestY)
    expect(chest.length).toBeGreaterThan(0)
    for (const ring of chest) expect(ring.sag).toBeUndefined()
  })

  it('свободный размер тянется вниз сильнее облегающего', () => {
    const loose = frontBack(lowest(part('tshirt', 'torso', 12).rings)).back
    const fitted = frontBack(lowest(part('tshirt', 'torso', -2).rings)).back
    expect(loose).toBeGreaterThan(fitted)
  })

  it('низ штанины сзади ложится на пятку, спереди почти не опускается', () => {
    const leg = part('trousers', 'leg', 6)
    const { front, back } = frontBack(lowest(leg.rings))
    expect(back).toBeGreaterThan(0.4)
    expect(back).toBeGreaterThan(front * 4)
  })

  it('туловище брюк закрыто шаговым швом и не провисает', () => {
    const torso = part('trousers', 'torso', 6)
    for (const ring of torso.rings) expect(ring.sag).toBeUndefined()
  })

  it('кожа держит форму и провисает меньше трикотажа', () => {
    const torso = part('jacket', 'torso', 8)
    expect(hemDropCm(torso, 'jacket', FABRIC_DRAPE.leather)).toBeLessThan(
      hemDropCm(torso, 'jacket', FABRIC_DRAPE.knit),
    )
  })
})

describe('свободная спина', () => {
  it('сзади контур ниже груди сужается медленнее, спереди — как раньше', () => {
    const slopes = backHangSlopes(CREASE_SEGMENTS, FABRIC_DRAPE.denim, 1)
    const front = slopes[CREASE_SEGMENTS / 4] as number
    const back = slopes[(3 * CREASE_SEGMENTS) / 4] as number
    expect(front).toBeCloseTo(1, 6)
    expect(back).toBeLessThan(0.5)
  })

  it('облегающая вещь повторяет спину: без запаса спина не выпрямляется', () => {
    expect(looseness(1)).toBe(0)
    const slopes = backHangSlopes(CREASE_SEGMENTS, FABRIC_DRAPE.leather, looseness(1))
    for (const slope of slopes) expect(slope).toBe(1)
  })

  it('у свободной рубашки спина над поясницей отходит от тела, а перед — нет', () => {
    const waistY = body.landmarks.waistY + 4
    /** Насколько контур сзади дальше от центра, чем спереди, у кольца над поясницей, см. */
    const backOverFront = (shiftCm: number) => {
      const ring = part('shirt', 'torso', shiftCm).rings.reduce((best, each) =>
        Math.abs(each.y - waistY) < Math.abs(best.y - waistY) ? each : best,
      )
      const radii = ring.radii ?? []
      const back = radii[(3 * radii.length) / 4] as number
      const front = radii[radii.length / 4] as number
      return back - front
    }
    // Облегающая рубашка (запас 2 см) повторяет спину, свободная висит с лопаток.
    expect(backOverFront(12)).toBeGreaterThan(backOverFront(-4) + 0.4)
  })
})

describe('жёсткость ткани', () => {
  it('у кожаной юбки складок меньше, чем у трикотажной', () => {
    const leather = part('skirt', 'torso', 6, 'Кожаная юбка')
    const knit = part('skirt', 'torso', 6, 'Трикотажная юбка')
    expect(leather.foldCount).toBeLessThan(knit.foldCount)
    expect(foldCountFor(10, FABRIC_DRAPE.denim)).toBeLessThan(foldCountFor(10, FABRIC_DRAPE.knit))
  })

  it('тяжёлый мягкий трикотаж опадает, жёсткая кожа держит клёш', () => {
    expect(flareScaleFor(FABRIC_DRAPE.knit)).toBeLessThan(flareScaleFor(FABRIC_DRAPE.leather))
    const hemWidth = (title: string) => lowest(part('skirt', 'torso', 6, title).rings).a
    expect(hemWidth('Трикотажная юбка')).toBeLessThan(hemWidth('Кожаная юбка'))
  })
})

describe('провисание на сетке', () => {
  const ring: LoftRing = {
    y: 50,
    a: 15,
    b: 12,
    centerX: 0,
    centerZ: 0,
    color: [0.5, 0.5, 0.5],
    features: { bust: 0, buttocks: 0, shoulderBlades: 0, belly: 0 },
    foldDepth: 0,
    sag: Array.from({ length: CREASE_SEGMENTS }, () => 2),
  }

  it('без складок кольцо опускается ровно', () => {
    expect(sagDrop(ring, 0, 48, 10)).toBe(2)
    expect(sagDrop(ring, 17, 48, 10)).toBe(2)
  })

  it('со складками подол идёт волной, среднее опускание сохраняется', () => {
    const folded = { ...ring, foldDepth: 1 }
    const drops = Array.from({ length: 48 }, (_, k) => sagDrop(folded, k, 48, 10))
    expect(Math.max(...drops) - Math.min(...drops)).toBeGreaterThan(1)
    const mean = drops.reduce((sum, drop) => sum + drop, 0) / drops.length
    expect(mean).toBeCloseTo(2, 0)
  })

  it('вершины нижнего кольца сетки опускаются ниже его высоты', () => {
    const above = { ...ring, y: 70, sag: undefined }
    const mesh = loftMesh([ring, above], DEFAULT_LOFT)
    const bottomY = Math.min(...Array.from(mesh.positions.filter((_, index) => index % 3 === 1)))
    expect(bottomY).toBeCloseTo(48, 3)
  })
})
