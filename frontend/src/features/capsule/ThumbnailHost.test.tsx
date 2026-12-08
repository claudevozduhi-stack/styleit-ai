import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { capsule } from '../../tests/fixtures'
import { ThumbnailHost } from './ThumbnailHost'
import { DEFAULT_MEASUREMENTS, thumbnailGarment } from './thumbnailGarment'
import { hasThumbnailWork, requestThumbnail, resetThumbnails } from './thumbnailStore'

const product = capsule.looks[0]!.items[0]!.product

describe('ThumbnailHost', () => {
  beforeEach(() => resetThumbnails())
  afterEach(() => vi.restoreAllMocks())

  it('без WebGL выключает миниатюры: карточки остаются с цветом вещи', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    const { container } = render(<ThumbnailHost />)
    act(() =>
      requestThumbnail({
        key: 'k',
        measurements: DEFAULT_MEASUREMENTS.female,
        garment: thumbnailGarment(product),
      }),
    )
    expect(hasThumbnailWork()).toBe(false)
    expect(container).toBeEmptyDOMElement()
  })
})
