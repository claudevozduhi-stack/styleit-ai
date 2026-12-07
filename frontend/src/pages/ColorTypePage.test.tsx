// Тесты анкеты цветотипа: выбранный цвет волос запоминается для волос 3D-фигуры.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api/client'
import { loadHairColor } from '../storage/localStore'
import type { ColorAnalysis } from '../types/analysis'
import { ColorTypePage } from './ColorTypePage'

const result: ColorAnalysis = {
  season: 'autumn',
  title: 'Тёплая осень',
  explanation: 'Тёплый подтон.',
  palette_hex: ['#8a5a2b'],
  avoid_hex: [],
}

describe('ColorTypePage', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => vi.restoreAllMocks())

  it('после определения цветотипа сохраняет выбранный цвет волос', async () => {
    vi.spyOn(api, 'colorType').mockResolvedValue(result)
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <ColorTypePage />
        </MemoryRouter>
      </QueryClientProvider>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Рыжий' }))
    fireEvent.click(screen.getByRole('button', { name: 'Определить цветотип' }))

    expect(await screen.findByText('Тёплая осень')).toBeInTheDocument()
    expect(loadHairColor()).toBe('#b5532d')
  })
})
