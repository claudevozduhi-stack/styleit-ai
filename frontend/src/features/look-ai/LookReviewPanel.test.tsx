import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../api/client'
import type { LookReview } from '../../types/lookAi'
import { LookReviewPanel } from './LookReviewPanel'
import { aiInput, stylistOutfit } from './testData'

const review: LookReview = {
  source: 'ai',
  body_type: 'hourglass',
  body_type_title: 'Песочные часы',
  fit_summary: 'Джинсы могут сесть плотно.',
  items: [
    {
      product_id: 2,
      title: 'Джинсы прямые',
      brand: 'Тест',
      size_label: 'M',
      recommended_size: 'L',
      confidence: 'medium',
      return_risk: 'medium',
      verdict: 'Размер M: тесно в бёдрах на 2.0 см за пределами сетки бренда.',
      comment: 'Возьмите L, если любите свободнее.',
    },
  ],
  harmony: { rating: 'good', colors: 'Белый с синим.', silhouettes: 'Прямой силуэт.' },
  advice: [{ kind: 'savings', text: 'Футболка базовая дешевле.' }],
  notice: null,
  disclaimer: 'Разбор носит справочный характер.',
}

function renderPanel() {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <LookReviewPanel input={aiInput(stylistOutfit)} />
    </QueryClientProvider>,
  )
}

describe('LookReviewPanel', () => {
  afterEach(() => vi.restoreAllMocks())

  it('разбирает образ только по кнопке и показывает карточки', async () => {
    const spy = vi.spyOn(api, 'reviewLook').mockResolvedValue(review)
    renderPanel()
    expect(spy).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: /Разобрать образ с ИИ/ }))
    expect(await screen.findByText('Джинсы могут сесть плотно.')).toBeInTheDocument()
    expect(spy).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Риск возврата средний')).toBeInTheDocument()
    expect(screen.getByText(/тесно в бёдрах на 2.0 см/)).toBeInTheDocument()
    expect(screen.getByText('Сочетаемость · Хорошо сочетается')).toBeInTheDocument()
    expect(screen.getByText('Футболка базовая дешевле.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Разобрать заново/ })).toBeInTheDocument()
  })

  it('без ИИ показывает только расчёт посадки и пометку', async () => {
    vi.spyOn(api, 'reviewLook').mockResolvedValue({
      ...review,
      source: 'rules',
      harmony: null,
      advice: [],
      notice: 'ИИ-сервис недоступен. Показан расчёт посадки без ИИ.',
      items: [{ ...review.items[0]!, comment: '' }],
    })
    renderPanel()
    fireEvent.click(screen.getByRole('button', { name: /Разобрать образ с ИИ/ }))
    expect(await screen.findByText(/расчёт посадки без ИИ/)).toBeInTheDocument()
    expect(screen.queryByText(/Сочетаемость/)).not.toBeInTheDocument()
    expect(screen.queryByText('Советы')).not.toBeInTheDocument()
  })

  it('показывает ошибку лимита', async () => {
    vi.spyOn(api, 'reviewLook').mockRejectedValue(new Error('Бесплатные ИИ-замены закончились'))
    renderPanel()
    fireEvent.click(screen.getByRole('button', { name: /Разобрать образ с ИИ/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent('закончились')
  })
})
