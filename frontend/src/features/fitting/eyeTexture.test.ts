// Тесты текстуры глаза: зрачок чёрный, радужка цвета тона, белок светлый.
import { describe, expect, it } from 'vitest'
import { EYE_TEXTURE_HEIGHT, EYE_TEXTURE_WIDTH, eyeTexturePixels } from './eyeTexture'

/** Средний цвет строки текстуры (sRGB 0..255). */
function rowColor(pixels: Uint8Array, row: number): [number, number, number] {
  const sum = [0, 0, 0]
  for (let column = 0; column < EYE_TEXTURE_WIDTH; column += 1) {
    for (let channel = 0; channel < 3; channel += 1) {
      sum[channel] =
        (sum[channel] as number) +
        (pixels[(row * EYE_TEXTURE_WIDTH + column) * 4 + channel] as number)
    }
  }
  return sum.map((value) => value / EYE_TEXTURE_WIDTH) as [number, number, number]
}

describe('текстура глаза', () => {
  const blue: [number, number, number] = [0.3, 0.45, 0.6]
  const pixels = eyeTexturePixels(blue)

  it('нужного размера и непрозрачная', () => {
    expect(pixels.length).toBe(EYE_TEXTURE_WIDTH * EYE_TEXTURE_HEIGHT * 4)
    for (let index = 3; index < pixels.length; index += 4 * 97) expect(pixels[index]).toBe(255)
  })

  it('у полюса чёрный зрачок, дальше радужка цвета тона, затем светлый белок', () => {
    const pupil = rowColor(pixels, 0)
    expect(Math.max(...pupil)).toBeLessThan(10)
    const iris = rowColor(pixels, Math.round(EYE_TEXTURE_HEIGHT * 0.1))
    // Голубая радужка: синий канал сильнее красного.
    expect(iris[2]).toBeGreaterThan(iris[0])
    const sclera = rowColor(pixels, Math.round(EYE_TEXTURE_HEIGHT * 0.3))
    expect(Math.min(...sclera)).toBeGreaterThan(180)
  })

  it('шов развёртки незаметен: первый и последний столбцы почти одного цвета', () => {
    const row = Math.round(EYE_TEXTURE_HEIGHT * 0.1)
    const first = pixels[row * EYE_TEXTURE_WIDTH * 4] as number
    const last = pixels[(row * EYE_TEXTURE_WIDTH + EYE_TEXTURE_WIDTH - 1) * 4] as number
    expect(Math.abs(first - last)).toBeLessThan(25)
  })
})
