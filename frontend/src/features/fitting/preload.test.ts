// Тест предзагрузки примерки: модель тела попадает в кэш под тем же ключом, что читает сцена.
import { QueryClient } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { HumanModel } from '../avatar/humanModel'
import { HUMAN_MODEL_QUERY_KEY, humanModelQuery, preloadFittingRoom } from './preload'

const fakeModel = { header: 'model' } as unknown as HumanModel

vi.mock('../avatar/humanLoader', () => ({
  loadHumanModel: vi.fn(() => Promise.resolve(fakeModel)),
}))
// Настоящий модуль сцены тянет three.js и WebGL: для проверки предзагрузки он не нужен.
vi.mock('./FittingScene', () => ({ default: () => null }))

describe('preloadFittingRoom', () => {
  afterEach(() => vi.clearAllMocks())

  it('кладёт модель тела в кэш, и сцена берёт её без второй загрузки', async () => {
    const client = new QueryClient()
    preloadFittingRoom(client)
    await vi.waitFor(() => expect(client.getQueryData(HUMAN_MODEL_QUERY_KEY)).toBe(fakeModel))
    const { loadHumanModel } = await import('../avatar/humanLoader')
    // Повторная предзагрузка (например, при входе в примерочную) не качает модель заново.
    preloadFittingRoom(client)
    await client.fetchQuery(humanModelQuery())
    expect(loadHumanModel).toHaveBeenCalledTimes(1)
  })
})
