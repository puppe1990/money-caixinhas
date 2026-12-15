import { createClient } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'
import { config } from 'dotenv'

import { ensureSchema } from '../src/db/ensure-schema.ts'
import * as schema from '../src/db/schema.ts'
import { mintApiToken } from '../src/lib/api-tokens.ts'
import { findUserByEmail } from '../src/lib/auth/repository.ts'

config({ path: ['.env.local', '.env'] })

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`)
  if (index === -1) return undefined
  return process.argv[index + 1]
}

function resolveDatabaseUrl(): string {
  const filePath = process.env.DATABASE_PATH?.trim()
  if (filePath) {
    return filePath.startsWith('file:') ? filePath : `file:${filePath}`
  }

  const tursoUrl = process.env.TURSO_DATABASE_URL
  if (!tursoUrl) {
    throw new Error('Defina DATABASE_PATH ou TURSO_DATABASE_URL.')
  }

  return tursoUrl
}

async function main() {
  const email = argValue('email')
  if (!email) {
    throw new Error(
      'Uso: npm run api-token:create -- --email <email> [--label cli]',
    )
  }

  const label = argValue('label') ?? 'cli'
  const url = resolveDatabaseUrl()
  const authToken = process.env.TURSO_AUTH_TOKEN
  const client = createClient({
    url,
    ...(authToken && !url.startsWith('file:') ? { authToken } : {}),
  })

  try {
    await ensureSchema(client)
    const db = drizzle({ client, schema })
    const user = await findUserByEmail(db, email)
    if (!user) {
      throw new Error(`Usuário não encontrado: ${email}`)
    }

    const minted = await mintApiToken(db, { userId: user.id, label })
    console.log(`Token criado para ${user.email} (${label}):`)
    console.log(minted.plaintext)
    console.log('Salve em ~/.config/caixinhas/config.json com modo 0600.')
  } finally {
    client.close()
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
