// Вид обуви, головного убора, сумки и платка по названию товара: от него зависит 3D-форма.
// Чистые функции без three.js.

/** Головной убор: шапка-бини, бейсболка или кепка, берет. */
export type HatKind = 'beanie' | 'cap' | 'beret'
/** Сумка: через плечо, в руке (тоут, портфель) или рюкзак. */
export type BagKind = 'crossbody' | 'tote' | 'backpack'
/** Ремень: обычный, тонкий или цепочка. */
export type BeltKind = 'regular' | 'thin' | 'chain'

/** Вид головного убора по названию. */
export function hatKindFor(title: string): HatKind {
  if (/бейсболк|кепк|козырьк/i.test(title)) return 'cap'
  if (/берет/i.test(title)) return 'beret'
  return 'beanie'
}

/** Вид сумки по названию. */
export function bagKindFor(title: string): BagKind {
  if (/рюкзак/i.test(title)) return 'backpack'
  if (/тоут|шопер|портфел|в руке|ручк/i.test(title)) return 'tote'
  return 'crossbody'
}

/** Вид ремня по названию. */
export function beltKindFor(title: string): BeltKind {
  if (/цепоч/i.test(title)) return 'chain'
  if (/тонк/i.test(title)) return 'thin'
  return 'regular'
}

/** Металл фурнитуры: золотистый у «золотых» вещей и цепочек, иначе серебристый. */
export function hardwareHexFor(title: string, colorName = ''): string {
  return /золот|цепоч/i.test(`${title} ${colorName}`) ? '#c9a227' : '#b9b6ae'
}
