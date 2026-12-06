// Тест подсказки: появляется, только если сервер не ответил за несколько секунд.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ServerWakeNotice } from './ServerWakeNotice'
import { WAKE_NOTICE_DELAY_MS } from './serverWake'

/** Рисует подсказку с отдельным кэшем запросов. */
function renderNotice() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ServerWakeNotice />
    </QueryClientProvider>,
  )
}

describe('ServerWakeNotice', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('показывает подсказку, пока спящий сервер не отвечает', async () => {
    vi.useFakeTimers()
    // Ответ не приходит: сервер ещё просыпается.
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>(() => undefined)),
    )
    renderNotice()
    expect(screen.queryByRole('status')).toBeNull()
    await act(() => vi.advanceTimersByTimeAsync(WAKE_NOTICE_DELAY_MS + 1000))
    expect(screen.getByRole('status')).toHaveTextContent('Сервер просыпается')
  })

  it('ничего не показывает, если сервер ответил сразу', async () => {
    vi.useFakeTimers()
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(Response.json({ status: 'ok' }))),
    )
    renderNotice()
    await act(() => vi.advanceTimersByTimeAsync(WAKE_NOTICE_DELAY_MS + 1000))
    expect(screen.queryByRole('status')).toBeNull()
  })
})
