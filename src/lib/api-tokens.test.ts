import { faker } from '@faker-js/faker'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { TestDatabase } from '#/db/test-db'
import { createUser } from '#/lib/auth/repository'
import {
  createApiTokenPlaintext,
  hashApiToken,
  listApiTokens,
  mintApiToken,
  resolveApiToken,
  revokeApiToken,
} from './api-tokens'

faker.seed(20261215)

async function createTestUser(db: TestDatabase, email: string) {
  const user = await createUser(db, {
    email,
    password: faker.internet.password({ length: 12 }),
  })

  return user
}

describe('api tokens', () => {
  let db: TestDatabase
  let userId: number

  beforeEach(async () => {
    const { createTestDb } = await import('#/db/test-db')
    db = await createTestDb()
    const user = await createTestUser(db, faker.internet.email().toLowerCase())
    userId = user.id
  })

  afterEach(async () => {
    await db.close()
  })

  it('gera plaintext cai_ com 32 bytes em hex', () => {
    const token = createApiTokenPlaintext()

    expect(token).toMatch(/^cai_[0-9a-f]{64}$/)
  })

  it('hasheia o token em sha256 sem guardar texto puro', async () => {
    const plaintext = createApiTokenPlaintext()
    const { token } = await mintApiToken(db, { userId, label: 'cli' })

    expect(token).not.toHaveProperty('tokenHash')
    expect(hashApiToken(plaintext)).toHaveLength(64)
    expect(hashApiToken(plaintext)).not.toBe(plaintext)
  })

  it('resuma o usuário a partir do token válido', async () => {
    const email = faker.internet.email().toLowerCase()
    const user = await createTestUser(db, email)
    const minted = await mintApiToken(db, { userId: user.id, label: 'mcp' })

    const resolved = await resolveApiToken(db, minted.plaintext)

    expect(resolved).toEqual({ id: user.id, email })
  })

  it('recusa token vazio, inválido ou revogado', async () => {
    const minted = await mintApiToken(db, { userId, label: 'cli' })

    expect(await resolveApiToken(db, '')).toBeNull()
    expect(await resolveApiToken(db, 'cai_invalido')).toBeNull()

    await revokeApiToken(db, userId, minted.token.id)

    expect(await resolveApiToken(db, minted.plaintext)).toBeNull()
  })

  it('lista tokens do usuário sem expor hash', async () => {
    const label = faker.commerce.department()
    await mintApiToken(db, { userId, label })

    const tokens = await listApiTokens(db, userId)

    expect(tokens).toHaveLength(1)
    expect(tokens[0]).toMatchObject({ userId, label })
    expect(tokens[0]).not.toHaveProperty('tokenHash')
  })

  it('impede revogar token de outro usuário', async () => {
    const other = await createTestUser(db, faker.internet.email().toLowerCase())
    const minted = await mintApiToken(db, { userId, label: 'cli' })

    await expect(revokeApiToken(db, other.id, minted.token.id)).rejects.toThrow(
      'Token não encontrado',
    )
  })

  it('recusa hash de token vazio', () => {
    expect(() => hashApiToken('')).toThrow('Token vazio')
  })
})
