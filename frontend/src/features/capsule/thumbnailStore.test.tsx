import { act, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { saveMeasurements } from '../../storage/localStore'
import { capsule } from '../../tests/fixtures'
import type { Measurements } from '../../types/body'
import { GarmentThumbnail } from './GarmentThumbnail'
import {
  STANDARD_FIGURES,
  thumbnailGarment,
  thumbnailKey,
  thumbnailMeasurements,
} from './thumbnailGarment'
import {
  disableThumbnails,
  failThumbnail,
  hasQueuedThumbnail,
  hasThumbnailWork,
  requeueThumbnail,
  requestThumbnail,
  resetThumbnails,
  resolveThumbnail,
  takeThumbnailJob,
  thumbnailUrl,
  type ThumbnailJob,
} from './thumbnailStore'

const product = capsule.looks[0]!.items[0]!.product

function job(key: string): ThumbnailJob {
  return {
    key,
    measurements: STANDARD_FIGURES.female,
    subject: { kind: 'garment', garment: thumbnailGarment(product) },
  }
}

describe('thumbnailStore', () => {
  beforeEach(() => {
    resetThumbnails()
    window.localStorage.clear()
  })

  it('отдаёт вещи по очереди и не дублирует одну и ту же', () => {
    requestThumbnail(job('a'))
    requestThumbnail(job('a'))
    requestThumbnail(job('b'))
    expect(takeThumbnailJob()?.key).toBe('a')
    expect(takeThumbnailJob()?.key).toBe('b')
    expect(takeThumbnailJob()).toBeNull()
    expect(hasQueuedThumbnail()).toBe(false)
    // Обе вещи ещё рисуются: сцена нужна, пока они не готовы.
    expect(hasThumbnailWork()).toBe(true)
  })

  it('хранит готовую картинку и больше не рисует эту вещь', () => {
    requestThumbnail(job('a'))
    takeThumbnailJob()
    resolveThumbnail('a', 'data:image/webp;base64,AAAA')
    expect(thumbnailUrl('a')).toBe('data:image/webp;base64,AAAA')
    requestThumbnail(job('a'))
    expect(hasThumbnailWork()).toBe(false)
  })

  it('возвращает в очередь вещь, которую сцена не успела нарисовать', () => {
    requestThumbnail(job('a'))
    const taken = takeThumbnailJob() as ThumbnailJob
    requeueThumbnail(taken)
    expect(takeThumbnailJob()?.key).toBe('a')
    resolveThumbnail('a', 'data:x')
    // Готовую вещь повторный возврат не трогает.
    requeueThumbnail(taken)
    expect(thumbnailUrl('a')).toBe('data:x')
  })

  it('неудачная вещь и выключение не оставляют работы для сцены', () => {
    requestThumbnail(job('a'))
    requestThumbnail(job('b'))
    takeThumbnailJob()
    failThumbnail('a')
    disableThumbnails()
    requestThumbnail(job('c'))
    expect(hasThumbnailWork()).toBe(false)
    expect(thumbnailUrl('b')).toBeNull()
  })
})

describe('GarmentThumbnail', () => {
  beforeEach(() => {
    resetThumbnails()
    window.localStorage.clear()
  })

  it('пока картинки нет, ничего не выводит, а потом показывает её', () => {
    render(<GarmentThumbnail product={product} />)
    expect(screen.queryByRole('img')).toBeNull()
    const queued = takeThumbnailJob() as ThumbnailJob
    expect(queued.subject.kind === 'garment' && queued.subject.garment.colorHex).toBe(
      product.color_hex,
    )
    act(() => resolveThumbnail(queued.key, 'data:image/webp;base64,AAAA'))
    expect(
      screen.getByRole('img', { name: `${product.title}, ${product.color_name}` }),
    ).toHaveAttribute('src', 'data:image/webp;base64,AAAA')
  })

  it('не подгоняет вещь под мерки человека из браузера', () => {
    const measurements: Measurements = {
      gender: 'male',
      heightCm: 185,
      weightKg: 82,
      chestCm: 104,
      waistCm: 88,
      hipsCm: 102,
    }
    saveMeasurements(measurements)
    render(<GarmentThumbnail product={product} />)
    const queued = takeThumbnailJob() as ThumbnailJob
    expect(queued.measurements).toEqual(thumbnailMeasurements(product))
    expect(queued.key).toBe(thumbnailKey(product.id))
  })
})
