// Тесты вешалки: четыре вещи на плечиках, картинка декоративная и скрыта от экранных дикторов.
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ClothesRack } from './ClothesRack'

describe('ClothesRack', () => {
  it('рисует четыре вещи, каждая со своей фактурой и плечиками', () => {
    const { container } = render(<ClothesRack />)
    const garments = container.querySelectorAll('.hanging-garment')
    expect(garments).toHaveLength(4)
    const textures = [...container.querySelectorAll('image')].map((image) =>
      image.getAttribute('href'),
    )
    expect(textures).toEqual([
      '/textures/fabric-knit-rough.jpg',
      '/textures/fabric-wool-rough.jpg',
      '/textures/fabric-woven-rough.jpg',
      '/textures/fabric-denim-rough.jpg',
    ])
  })

  it('ссылки на заливки внутри SVG не пересекаются между вещами', () => {
    const { container } = render(<ClothesRack />)
    const ids = [...container.querySelectorAll('pattern, clipPath, linearGradient, filter')].map(
      (node) => node.id,
    )
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('декоративная: скрыта от экранных дикторов', () => {
    const { container } = render(<ClothesRack />)
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true')
  })
})
