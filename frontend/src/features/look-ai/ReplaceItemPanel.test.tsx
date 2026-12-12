import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import type { ReactElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../api/client'
import { ReplaceItemPanel } from './ReplaceItemPanel'
import { aiInput, comboOutfit, option, replaceResponse } from './testData'

function renderPanel(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>)
}

const tshirt = comboOutfit.items.find((item) => item.product.id === 1)!

describe('ReplaceItemPanel', () => {
  afterEach(() => vi.restoreAllMocks())

  it('ничего не запрашивает, пока пользователь не выберет пожелание', () => {
    const spy = vi.spyOn(api, 'replaceItem')
    renderPanel(<ReplaceItemPanel input={aiInput(comboOutfit)} item={tshirt} onApply={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /Заменить вещь/ }))
    expect(screen.getByRole('button', { name: 'Дешевле' })).toBeInTheDocument()
    expect(spy).not.toHaveBeenCalled()
  })

  it('показывает замену с причиной, ценой и перерасходом и применяет выбранный режим', async () => {
    const spy = vi.spyOn(api, 'replaceItem').mockResolvedValue(replaceResponse)
    const onApply = vi.fn()
    renderPanel(<ReplaceItemPanel input={aiInput(comboOutfit)} item={tshirt} onApply={onApply} />)
    fireEvent.click(screen.getByRole('button', { name: /Заменить вещь/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Дешевле' }))

    expect(await screen.findByText('Чёрный цвет из палитры.')).toBeInTheDocument()
    const [body] = spy.mock.calls[0]!
    expect(body.wish).toBe('cheaper')
    expect(body.replace_product_id).toBe(1)
    expect(screen.getByText(/\+3\s000 ₸/)).toBeInTheDocument()
    expect(screen.getByText(/выходит за бюджет на 10\s000 ₸/)).toBeInTheDocument()
    expect(screen.getByText(/остаток 1\s000 ₸/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Во всей капсуле/ }))
    expect(onApply).toHaveBeenCalledWith(option, 'everywhere')
  })

  it('показывает пометку, если варианты подобраны без ИИ', async () => {
    vi.spyOn(api, 'replaceItem').mockResolvedValue({
      ...replaceResponse,
      source: 'rules',
      notice: 'ИИ-сервис недоступен. Варианты подобраны по правилам, без ИИ.',
    })
    renderPanel(<ReplaceItemPanel input={aiInput(comboOutfit)} item={tshirt} onApply={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /Заменить вещь/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Другой цвет' }))
    expect(await screen.findByText(/без ИИ/)).toBeInTheDocument()
  })

  it('показывает ошибку сервера', async () => {
    vi.spyOn(api, 'replaceItem').mockRejectedValue(new Error('В каталоге нет подходящих вещей'))
    renderPanel(<ReplaceItemPanel input={aiInput(comboOutfit)} item={tshirt} onApply={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /Заменить вещь/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Строже' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('нет подходящих вещей')
  })
})
