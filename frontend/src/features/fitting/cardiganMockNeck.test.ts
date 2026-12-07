// Тесты кардигана и футболки с высоким воротником: кардиган без капюшона, с глубоким
// V-вырезом и горловиной у основания шеи; у футболки «с высоким воротником» — сплошная
// трикотажная стойка вокруг шеи.
import { describe, expect, it } from 'vitest'
import { testHumanModel as model } from '../../tests/humanModelFixture'
import type { SizeOption } from '../../types/analysis'
import { fitHuman } from '../avatar/humanFit'
import { humanBodyModel } from '../avatar/humanSections'
import type { MeshData } from '../avatar/loft'
import { collarKindFor } from './collars'
import { buildGarment } from './garment'
import { isCardigan, necklineFor } from './neckline'
import { garmentSceneData } from './scene'

const body = humanBodyModel(
  model,
  fitHuman(model, {
    gender: 'female',
    heightCm: 168,
    weightKg: 60,
    chestCm: 90,
    waistCm: 70,
    hipsCm: 96,
  }),
)

const option: SizeOption = {
  size_label: 'M',
  size_order: 0,
  score: 0,
  zones: (['chest', 'waist', 'hips'] as const).map((zone, index) => {
    const bodyCm = [90, 70, 96][index] as number
    return {
      zone,
      body_cm: bodyCm,
      size_min_cm: bodyCm + 4,
      size_max_cm: bodyCm + 8,
      excess_cm: 0,
      fit: 'good' as const,
    }
  }),
}

/** Наибольшая высота вершин сетки. */
function topY(mesh: MeshData): number {
  let top = -Infinity
  for (let index = 1; index < mesh.positions.length; index += 3)
    top = Math.max(top, mesh.positions[index] as number)
  return top
}

describe('кардиган', () => {
  const title = 'Тонкий трикотажный кардиган на пуговицах'

  it('без капюшона и с V-вырезом глубже, чем у футболки', () => {
    expect(isCardigan('hoodie', title)).toBe(true)
    expect(collarKindFor('hoodie', title)).toBe('none')
    expect(collarKindFor('hoodie', 'Кардиган с капюшоном')).toBe('hood')
    const cardigan = necklineFor('hoodie', title)!
    const tee = necklineFor('tshirt', 'Футболка с V-образным вырезом')!
    expect(cardigan.kind).toBe('v')
    expect(cardigan.depthCm).toBeGreaterThan(tee.depthCm)
  })

  it('горловина у основания шеи, а у худи — выше, под подбородком', () => {
    const top = (name: string) =>
      Math.max(
        ...buildGarment(body, 'hoodie', option, '#5e1e26', 'product', name)[0]!.rings.map(
          (r) => r.y,
        ),
      )
    expect(top(title)).toBeCloseTo(body.landmarks.neckBaseY, 0)
    expect(top('Флисовое худи')).toBeGreaterThan(top(title) + 2)
  })
})

describe('футболка с высоким воротником', () => {
  const title = 'Футболка с высоким воротником и сборками'

  it('сплошная стойка у футболки с высоким воротником, у обычной — нет', () => {
    expect(collarKindFor('tshirt', title)).toBe('mock')
    expect(collarKindFor('tshirt', 'Водолазка')).toBe('mock')
    expect(collarKindFor('tshirt', 'Свободная хлопковая футболка')).toBe('none')
  })

  it('стойка поднимается над горловиной на несколько сантиметров', () => {
    const parts = buildGarment(body, 'tshirt', option, '#d8c3a5', 'product', title)
    const scene = garmentSceneData(parts, 'tshirt', title, body)
    expect(scene.collars).toHaveLength(1)
    const rise = topY(scene.collars[0]!) - topY(scene.meshes[0]!)
    expect(rise).toBeGreaterThan(2.5)
    expect(rise).toBeLessThan(6)
  })
})
