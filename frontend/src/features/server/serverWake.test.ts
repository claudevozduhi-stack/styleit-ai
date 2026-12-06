// Тесты «будильника» сервера: когда показывать подсказку о пробуждении.
import { describe, expect, it } from 'vitest'
import { KEEP_AWAKE_INTERVAL_MS, WAKE_NOTICE_DELAY_MS, isServerWaking } from './serverWake'

describe('isServerWaking', () => {
  it('не показывает подсказку при быстром ответе', () => {
    expect(isServerWaking('pending', 0)).toBe(false)
    expect(isServerWaking('pending', WAKE_NOTICE_DELAY_MS - 1)).toBe(false)
  })

  it('показывает подсказку, пока сервер долго не отвечает', () => {
    expect(isServerWaking('pending', WAKE_NOTICE_DELAY_MS)).toBe(true)
    expect(isServerWaking('pending', 45_000)).toBe(true)
  })

  it('прячет подсказку, когда сервер ответил или окончательно недоступен', () => {
    expect(isServerWaking('success', 45_000)).toBe(false)
    expect(isServerWaking('error', 45_000)).toBe(false)
  })

  it('повторяет проверку чаще, чем Render усыпляет сервер (15 минут)', () => {
    expect(KEEP_AWAKE_INTERVAL_MS).toBeLessThan(15 * 60 * 1000)
  })
})
