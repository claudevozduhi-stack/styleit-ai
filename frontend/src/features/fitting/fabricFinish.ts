// Отделка ткани по названию товара: прозрачность (тюль, шифон, органза, сетка) и жатая
// фактура (марлевка, жатый хлопок, креш). Каталог хранит только факты, отдельного поля
// нет, поэтому отделка узнаётся по словам в названии, как ткань и рисунок.

/** Отделка ткани; поля независимы: бывает и прозрачный жатый шифон. */
export interface FabricFinish {
  /** Непрозрачность одного слоя ткани (0..1); null — ткань непрозрачная. */
  sheerOpacity: number | null
  /** Жатая ткань: мелкие неровные продольные заломы по всей поверхности. */
  crinkle: boolean
}

/**
 * Прозрачные ткани и непрозрачность одного слоя. Тюль и сетка редкие, сквозь них хорошо
 * видно тело; органза плотнее; шифон — самый плотный из прозрачных. Тело сквозь один
 * слой видно на долю (1 − непрозрачность); у юбки и платья под тканью подкладка
 * (lining.ts), прозрачными остаются рукава и полоса у подола.
 */
const SHEER_TITLE: Array<[RegExp, number]> = [
  [/тюл|фатин|сетк|tulle|mesh/i, 0.45],
  [/органз|organza/i, 0.55],
  [/шифон|chiffon/i, 0.65],
]

/** Жатые ткани: марлевка (муслин), жатый хлопок, креш. */
const CRINKLE_TITLE = /марлев|муслин|жат|креш|gauze|muslin|crinkle|crushed/i

/** Обычная ткань: непрозрачная и гладкая. */
export const PLAIN_FINISH: FabricFinish = { sheerOpacity: null, crinkle: false }

/** Отделка ткани по названию товара. */
export function finishFor(title = ''): FabricFinish {
  const sheer = SHEER_TITLE.find(([pattern]) => pattern.test(title))
  return { sheerOpacity: sheer ? sheer[1] : null, crinkle: CRINKLE_TITLE.test(title) }
}

/** Ключ программы шейдера: код зависит от того, есть ли прозрачность и заломы. */
export function finishProgramKey(finish: FabricFinish): string {
  return `finish-${finish.sheerOpacity === null ? 'opaque' : 'sheer'}-${finish.crinkle ? 'crinkle' : 'flat'}`
}
