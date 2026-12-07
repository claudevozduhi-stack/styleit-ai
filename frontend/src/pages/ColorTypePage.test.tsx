// Тесты анкеты цветотипа: вопроса про вены нет, подтон на сервер не отправляется.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api/client'
import { loadHairColor } from '../storage/localStore'
import type { ColorAnalysis } from '../types/analysis'
import { ColorTypePage } from './ColorTypePage'

const RESULT: ColorAnalysis = {
  season: 'spring',
  title: 'Весна',
  explanation: 'Тёплый подтон, светлые или средние волосы, мягкий контраст.',
  palette_hex: ['#f6d6a8', '#f4a261'],
  avoid_hex: ['#000000'],
}

/** Рисует страницу с собственным клиентом запросов. */
function renderPage() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <ColorTypePage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('ColorTypePage', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => vi.restoreAllMocks())

  it('не спрашивает про вены и показывает только кожу, волосы и глаза', () => {
    renderPage()
    expect(screen.queryByText(/вен/i)).toBeNull()
    expect(screen.queryByRole('radio')).toBeNull()
    expect(screen.getByRole('group', { name: 'Кожа' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: /Волосы/ })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Глаза' })).toBeInTheDocument()
  })

  it('отправляет только цвета, без подтона, и показывает результат', async () => {
    const colorType = vi.spyOn(api, 'colorType').mockResolvedValue(RESULT)
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /Определить/ }))

    await waitFor(() => expect(screen.getByText('Весна')).toBeInTheDocument())
    const body = colorType.mock.calls[0][0]
    expect(Object.keys(body).sort()).toEqual(['eye_hex', 'hair_hex', 'skin_hex'])
  })

  it('после определения цветотипа запоминает цвет волос для 3D-фигуры', async () => {
    vi.spyOn(api, 'colorType').mockResolvedValue(RESULT)
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Рыжий' }))
    fireEvent.click(screen.getByRole('button', { name: 'Определить цветотип' }))

    expect(await screen.findByText('Весна')).toBeInTheDocument()
    expect(loadHairColor()).toBe('#b5532d')
  })
})
