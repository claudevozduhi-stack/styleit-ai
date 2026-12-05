// Тесты главной: шаги сервиса идут по порядку, цветотип и примерка — отдельные шаги.
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { HomePage } from './HomePage'

describe('HomePage', () => {
  it('показывает пять шагов: мерки, цветотип, стиль, капсула, примерка', () => {
    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>,
    )
    const steps = screen.getByRole('region', { name: 'Пять шагов до образа' })
    const items = within(steps).getAllByRole('listitem')
    const titles = items.map((item) => item.querySelector('p.text-2xl')?.textContent)
    expect(titles).toEqual(['Мерки', 'Цветотип', 'Стиль', 'Капсула', 'Примерка'])
    expect(within(items[1]).getByRole('link')).toHaveAttribute('href', '/color-type')
  })
})
