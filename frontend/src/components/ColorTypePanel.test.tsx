// Тесты панели цветотипа: приглашение без цветотипа и сводка, когда он уже определён.
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import type { ColorAnalysis } from '../types/analysis'
import { ColorTypePanel } from './ColorTypePanel'

const colorType: ColorAnalysis = {
  season: 'autumn',
  title: 'Тёплая осень',
  explanation: 'Тёплый подтон и глубокие цвета.',
  palette_hex: ['#8a5a2b', '#c47a3d', '#556b2f'],
  avoid_hex: ['#ff00ff'],
}

/** Рисует панель с цветотипом или без. */
function renderPanel(value: ColorAnalysis | null) {
  render(
    <MemoryRouter>
      <ColorTypePanel colorType={value} reason="Нужен для подбора цветов." />
    </MemoryRouter>,
  )
}

describe('ColorTypePanel', () => {
  it('без цветотипа приглашает его определить и объясняет зачем', () => {
    renderPanel(null)
    expect(screen.getByText('Нужен для подбора цветов.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Определить цветотип/ })).toHaveAttribute(
      'href',
      '/color-type',
    )
  })

  it('с цветотипом показывает его название и даёт изменить', () => {
    renderPanel(colorType)
    expect(screen.getByText('Тёплая осень')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Определить цветотип/ })).toBeNull()
    expect(screen.getByRole('link', { name: 'Изменить' })).toHaveAttribute('href', '/color-type')
  })
})
