// Тесты каркаса: мобильное меню открывается и закрывается, иконки ведут на свои страницы.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Layout } from './Layout'

/** Рисует каркас с пустой страницей по заданному адресу. */
function renderLayout(path = '/measurements') {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <Layout>
          <p>Содержимое</p>
        </Layout>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('Layout', () => {
  // Каркас будит сервер запросом /health: отвечаем на него сразу, без сети.
  const fetchMock = vi.fn(() => Promise.resolve(Response.json({ status: 'ok' })))
  beforeEach(() => vi.stubGlobal('fetch', fetchMock))
  afterEach(() => {
    vi.unstubAllGlobals()
    fetchMock.mockClear()
  })

  it('при открытии страницы будит сервер запросом /health без данных о человеке', async () => {
    renderLayout()
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit | undefined]
    expect(url).toMatch(/\/health$/)
    expect(init?.body).toBeUndefined()
    expect(JSON.stringify(init?.headers ?? {})).not.toContain('X-Client-Id')
  })

  it('открывает мобильное меню и закрывает его после выбора пункта', () => {
    renderLayout()
    const toggle = screen.getByRole('button', { name: 'Открыть меню' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')

    fireEvent.click(toggle)
    const menu = document.getElementById('mobile-menu') as HTMLElement
    expect(screen.getByRole('button', { name: 'Закрыть меню' })).toHaveAttribute(
      'aria-expanded',
      'true',
    )

    fireEvent.click(within(menu).getByRole('link', { name: 'Капсула' }))
    expect(document.getElementById('mobile-menu')).toBeNull()
  })

  it('иконки шапки ведут к меркам и капсуле', () => {
    renderLayout()
    expect(screen.getByRole('link', { name: 'Мои мерки' })).toHaveAttribute('href', '/measurements')
    expect(screen.getByRole('link', { name: 'Моя капсула' })).toHaveAttribute('href', '/capsule')
  })

  it('показывает содержимое страницы и подвал со ссылкой на приватность', () => {
    renderLayout('/')
    expect(screen.getByText('Содержимое')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Приватность и удаление' })).toHaveAttribute(
      'href',
      '/privacy',
    )
  })

  it('«Цветотип» — отдельная кнопка в шапке на любой ширине', () => {
    renderLayout()
    const nav = screen.getByRole('navigation', { name: 'Основное меню' })
    const buttons = within(nav).getAllByRole('link', { name: 'Цветотип' })
    // На широком экране кнопка заменяет пункт меню, поэтому ссылка ровно одна и не в списке.
    expect(buttons).toHaveLength(1)
    expect(buttons[0]).toHaveAttribute('href', '/color-type')
    expect(buttons[0].closest('li')).toBeNull()
  })

  it('мобильное меню и подвал идут по шагам: мерки, цветотип, стиль, капсула', () => {
    renderLayout()
    fireEvent.click(screen.getByRole('button', { name: 'Открыть меню' }))
    const menu = document.getElementById('mobile-menu') as HTMLElement
    const menuLabels = within(menu)
      .getAllByRole('link')
      .map((link) => link.textContent)
    expect(menuLabels).toEqual(['Мерки', 'Цветотип', 'Стиль', 'Капсула', 'Приватность'])

    const footer = screen.getByRole('contentinfo')
    const footerSteps = within(footer)
      .getAllByRole('link')
      .map((link) => link.textContent)
      .slice(0, 4)
    expect(footerSteps).toEqual(['Мерки', 'Цветотип', 'Стиль', 'Капсула'])
  })

  it('кнопка «Поддержка» в шапке ведёт на страницу помощи', () => {
    renderLayout()
    const nav = screen.getByRole('navigation', { name: 'Основное меню' })
    expect(within(nav).getByRole('link', { name: 'Поддержка' })).toHaveAttribute('href', '/support')
    expect(screen.getByRole('link', { name: 'Поддержка и вопросы' })).toHaveAttribute(
      'href',
      '/support',
    )
  })
})
