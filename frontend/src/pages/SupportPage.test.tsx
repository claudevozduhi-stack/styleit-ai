// Тесты страницы поддержки: темы и вопросы видны, ответ раскрывается, ссылки ведут на шаги.
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { SupportPage } from './SupportPage'

/** Рисует страницу поддержки. */
function renderPage() {
  render(
    <MemoryRouter>
      <SupportPage />
    </MemoryRouter>,
  )
}

describe('SupportPage', () => {
  it('показывает темы вопросов', () => {
    renderPage()
    for (const name of [
      'Мерки и размер',
      'Цветотип и капсула',
      '3D-примерка',
      'Данные и приватность',
    ]) {
      expect(screen.getByRole('region', { name })).toBeInTheDocument()
    }
  })

  it('раскрывает ответ по нажатию на вопрос', () => {
    renderPage()
    const question = screen.getByText('Что означают цвета на одежде?')
    const details = question.closest('details') as HTMLDetailsElement
    expect(details.open).toBe(false)
    fireEvent.click(question)
    expect(details.open).toBe(true)
  })

  it('ссылки в ответах ведут на страницы сайта', () => {
    renderPage()
    expect(screen.getByRole('link', { name: '«Мерки»' })).toHaveAttribute('href', '/measurements')
    expect(screen.getByRole('link', { name: '«Приватность»' })).toHaveAttribute('href', '/privacy')
    expect(screen.getByRole('link', { name: /К меркам/ })).toHaveAttribute('href', '/measurements')
  })
})
