// Тесты переключателя локаций: выбор, отметка выбранной и состояние загрузки панорамы.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { LocationSwitch } from './LocationSwitch'
import { locationQueryKey, type FittingLocation } from './locations'

function renderSwitch(location: FittingLocation, client = new QueryClient()) {
  const onChange = vi.fn()
  render(
    <QueryClientProvider client={client}>
      <LocationSwitch location={location} onChange={onChange} />
    </QueryClientProvider>,
  )
  return onChange
}

describe('LocationSwitch', () => {
  it('показывает четыре локации и отмечает выбранную', () => {
    renderSwitch('studio')
    expect(screen.getAllByRole('button')).toHaveLength(4)
    expect(screen.getByRole('button', { name: 'Локация: студия' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('передаёт выбранную локацию', () => {
    const onChange = renderSwitch('studio')
    fireEvent.click(screen.getByRole('button', { name: 'Локация: парк' }))
    expect(onChange).toHaveBeenCalledWith('park')
  })

  it('пока панорама не загружена, пишет об этом', () => {
    renderSwitch('street')
    expect(screen.getByRole('status')).toHaveTextContent('Загружаем локацию')
  })

  it('когда панорама в кэше, строки загрузки нет', () => {
    const client = new QueryClient()
    client.setQueryData(locationQueryKey('loft'), { background: {}, lighting: {} })
    renderSwitch('loft', client)
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
