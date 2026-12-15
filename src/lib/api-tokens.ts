import { createHash, randomBytes } from 'node:crypto'
import { and, desc, eq } from 'drizzle-orm'
import type { LibSQLDatabase } from 'drizzle-orm/libsql'

import { apiTokens, users } from '#/db/schema'
import type * as schema from '#/db/schema'

type Database = LibSQLDatabase<typeof schema>

export const API_TOKEN_PREFIX = 'cai_'

export type ApiTokenSummary = {
  id: number
  userId: number
  label: string
  createdAt: string
}

export type ApiTokenUser = {
  id: number
  email: string
}

export function hashApiToken(plain: string): string {
  if (typeof plain !== 'string' || plain.length === 0) {
    throw new Error('Token vazio')
  }

  return createHash('sha256').update(plain, 'utf8').digest('hex')
}

export function createApiTokenPlaintext(): string {
  return `${API_TOKEN_PREFIX}${randomBytes(32).toString('hex')}`
}

function mapToken(row: typeof apiTokens.$inferSelect): ApiTokenSummary {
  return {
    id: row.id,
    userId: row.userId,
    label: row.label,
    createdAt: row.createdAt,
  }
}

export async function mintApiToken(
  db: Database,
  input: { userId: number; label?: string },
) {
  const plaintext = createApiTokenPlaintext()
  const [created] = await db
    .insert(apiTokens)
    .values({
      userId: input.userId,
      tokenHash: hashApiToken(plaintext),
      label: (input.label ?? '').trim(),
    })
    .returning()

  return { token: mapToken(created), plaintext }
}

export async function listApiTokens(
  db: Database,
  userId: number,
): Promise<ApiTokenSummary[]> {
  const rows = await db
    .select()
    .from(apiTokens)
    .where(eq(apiTokens.userId, userId))
    .orderBy(desc(apiTokens.id))

  return rows.map(mapToken)
}

export async function revokeApiToken(
  db: Database,
  userId: number,
  tokenId: number,
) {
  const [deleted] = await db
    .delete(apiTokens)
    .where(and(eq(apiTokens.id, tokenId), eq(apiTokens.userId, userId)))
    .returning()

  if (!deleted) {
    throw new Error('Token não encontrado')
  }

  return { id: deleted.id }
}

export async function resolveApiToken(
  db: Database,
  plain: string | null | undefined,
): Promise<ApiTokenUser | null> {
  const raw = typeof plain === 'string' ? plain.trim() : ''
  if (!raw) {
    return null
  }

  const [row] = await db
    .select({ id: users.id, email: users.email })
    .from(apiTokens)
    .innerJoin(users, eq(apiTokens.userId, users.id))
    .where(eq(apiTokens.tokenHash, hashApiToken(raw)))

  return row ?? null
}
