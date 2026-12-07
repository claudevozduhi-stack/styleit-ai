// Причёска и цвет волос 3D-фигуры из браузера: выбор в каталоге на странице мерок и цвет
// волос из анкеты цветотипа (storage/localStore.ts).
import { useState } from 'react'
import { loadHairColor, loadHairStyle } from '../../storage/localStore'
import type { BodyGender } from '../../types/body'
import { resolveHairStyle, type HairStyle } from '../avatar/hairStyles'

/** Причёска для сцены: параметры волос и их цвет. */
export interface HairLook {
  style: HairStyle
  /** Цвет волос из цветотипа (sRGB HEX) или null — тогда цвет по тону кожи. */
  color: string | null
}

/** Причёска для фигуры gender; читается из хранилища один раз при открытии страницы. */
export function useHairLook(gender: BodyGender): HairLook {
  const [stored] = useState(() => ({ id: loadHairStyle(), color: loadHairColor() }))
  return { style: resolveHairStyle(gender, stored.id), color: stored.color }
}
