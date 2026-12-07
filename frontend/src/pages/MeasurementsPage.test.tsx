import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import { loadMeasurements, loadHairStyle } from '../storage/localStore'
import { MeasurementsPage } from './MeasurementsPage'

/** Рендерит страницу мерок внутри роутера (на ней есть ссылка на следующий шаг). */
function renderPage() {
  render(
    <MemoryRouter>
      <MeasurementsPage />
    </MemoryRouter>,
  )
}

const field = (label: string) => screen.getByLabelText(new RegExp(label)) as HTMLInputElement

describe('MeasurementsPage: быстрый выбор размера', () => {
  beforeEach(() => localStorage.clear())

  it('заполняет обхваты серединами диапазона и показывает диапазон', () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /^M RU/ }))

    expect(field('Обхват груди').value).toBe('92')
    expect(field('Обхват талии').value).toBe('73')
    expect(field('Обхват бёдер').value).toBe('97')
    expect(screen.getByText('Для M обычно 90–94 см')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^M RU/ })).toHaveAttribute('aria-pressed', 'true')
  })

  it('пересчитывает значения при смене фигуры и не трогает рост', () => {
    renderPage()
    fireEvent.change(field('Рост'), { target: { value: '180' } })
    fireEvent.click(screen.getByRole('button', { name: /^L RU/ }))
    fireEvent.click(screen.getByLabelText('Мужская'))

    expect(field('Обхват груди').value).toBe('107')
    expect(field('Рост').value).toBe('180')
    expect(screen.getByRole('button', { name: /^L RU/ })).toHaveTextContent('RU 50')
  })

  it('позволяет поправить подставленное значение вручную', () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /^S RU/ }))
    fireEvent.change(field('Обхват талии'), { target: { value: '70' } })

    expect(field('Обхват талии').value).toBe('70')
  })
})

describe('MeasurementsPage: кнопка «Дальше»', () => {
  beforeEach(() => localStorage.clear())

  /** Страница мерок и заглушка следующего шага, чтобы увидеть переход. */
  function renderWithNextStep() {
    render(
      <MemoryRouter initialEntries={['/measurements']}>
        <Routes>
          <Route path="/measurements" element={<MeasurementsPage />} />
          <Route path="/color-type" element={<p>Шаг «Цветотип»</p>} />
        </Routes>
      </MemoryRouter>,
    )
  }

  it('сохраняет верные мерки и открывает шаг «Цветотип»', () => {
    renderWithNextStep()
    fireEvent.click(screen.getByRole('button', { name: /^M RU/ }))
    fireEvent.change(field('Рост'), { target: { value: '168' } })
    fireEvent.change(field('Вес'), { target: { value: '60' } })
    fireEvent.click(screen.getByRole('button', { name: /Дальше: цветотип/ }))

    expect(screen.getByText('Шаг «Цветотип»')).toBeInTheDocument()
    expect(loadMeasurements()?.heightCm).toBe(168)
  })

  it('после сохранения нет надписи: об успехе говорит кнопка, после правки — снова «Сохранить»', () => {
    renderWithNextStep()
    fireEvent.click(screen.getByRole('button', { name: /^M RU/ }))
    fireEvent.change(field('Рост'), { target: { value: '170' } })
    fireEvent.change(field('Вес'), { target: { value: '60' } })
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))

    expect(screen.getByRole('button', { name: 'Сохранено' })).toBeInTheDocument()
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.queryByText(/Мерки сохранены/)).toBeNull()
    expect(screen.queryByRole('complementary', { name: 'Цветотип' })).toBeNull()

    fireEvent.change(field('Вес'), { target: { value: '61' } })
    expect(screen.getByRole('button', { name: 'Сохранить' })).toBeInTheDocument()
  })

  it('при ошибках остаётся на мерках и ничего не сохраняет', () => {
    renderWithNextStep()
    fireEvent.click(screen.getByRole('button', { name: /Дальше: цветотип/ }))

    expect(screen.queryByText('Шаг «Цветотип»')).toBeNull()
    expect(screen.getByRole('button', { name: 'Сохранить' })).toBeInTheDocument()
    expect(loadMeasurements()).toBeNull()
  })
})

describe('MeasurementsPage: каталог причёсок', () => {
  beforeEach(() => localStorage.clear())

  it('показывает причёски фигуры и сразу запоминает выбор', () => {
    renderPage()
    const catalog = screen.getByRole('group', { name: 'Причёска' })
    expect(within(catalog).getByRole('button', { name: /До плеч/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    fireEvent.click(within(catalog).getByRole('button', { name: /Кудрявые/ }))
    expect(loadHairStyle()).toBe('curly')
    expect(within(catalog).getByRole('button', { name: /Кудрявые/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('у мужской фигуры — мужские причёски', () => {
    renderPage()
    fireEvent.click(screen.getByLabelText('Мужская'))
    const catalog = screen.getByRole('group', { name: 'Причёска' })
    expect(within(catalog).getByRole('button', { name: /Лысая/ })).toBeInTheDocument()
    expect(within(catalog).queryByRole('button', { name: /Пучок/ })).toBeNull()
    expect(within(catalog).getByRole('button', { name: /Классика/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })
})
