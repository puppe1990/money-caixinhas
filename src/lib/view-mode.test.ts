import { faker } from '@faker-js/faker'
import { describe, expect, it } from 'vitest'

import {
  CAIXINHAS_VIEW_MODE_KEY,
  parseCaixinhasViewMode,
  readCaixinhasViewMode,
  saveCaixinhasViewMode,
} from './view-mode'

faker.seed(20261215)

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value)
    },
    data,
  }
}

describe('view mode', () => {
  it('cai em grade para valor ausente ou desconhecido', () => {
    expect(parseCaixinhasViewMode(null)).toBe('grid')
    expect(parseCaixinhasViewMode(faker.lorem.word())).toBe('grid')
    expect(parseCaixinhasViewMode('list')).toBe('list')
    expect(parseCaixinhasViewMode('grid')).toBe('grid')
  })

  it('lê a preferência salva no storage', () => {
    const storage = fakeStorage({ [CAIXINHAS_VIEW_MODE_KEY]: 'list' })

    expect(readCaixinhasViewMode(storage)).toBe('list')
    expect(readCaixinhasViewMode(null)).toBe('grid')
  })

  it('salva a preferência no storage', () => {
    const storage = fakeStorage()

    saveCaixinhasViewMode(storage, 'list')

    expect(storage.getItem(CAIXINHAS_VIEW_MODE_KEY)).toBe('list')
  })

  it('não quebra quando o storage lança erro', () => {
    const broken = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
    }

    expect(readCaixinhasViewMode(broken)).toBe('grid')
    expect(() => saveCaixinhasViewMode(broken, 'list')).not.toThrow()
  })
})
