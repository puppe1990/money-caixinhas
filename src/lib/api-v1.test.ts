import { faker } from '@faker-js/faker'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { TestDatabase } from '#/db/test-db'
import { mintApiToken } from '#/lib/api-tokens'
import { createUser } from '#/lib/auth/repository'
import { handleApiV1 } from './api-v1'

faker.seed(20261215)

type ApiResponse = {
  status: number
  json: Record<string, unknown>
}

async function createTestUser(db: TestDatabase, email: string) {
  return createUser(db, {
    email,
    password: faker.internet.password({ length: 12 }),
  })
}

async function createUserSession(db: TestDatabase) {
  const email = faker.internet.email().toLowerCase()
  const user = await createTestUser(db, email)
  const minted = await mintApiToken(db, { userId: user.id, label: 'teste' })
  return { user, token: minted.plaintext }
}

describe('handleApiV1', () => {
  let db: TestDatabase
  let userId: number
  let token: string

  beforeEach(async () => {
    const { createTestDb } = await import('#/db/test-db')
    db = await createTestDb()
    const session = await createUserSession(db)
    userId = session.user.id
    token = session.token
  })

  afterEach(async () => {
    await db.close()
  })

  async function callApi(opts: {
    method?: string
    path: string
    token?: string | null
    body?: unknown
    query?: Record<string, string>
  }): Promise<ApiResponse> {
    const url = new URL(opts.path, 'http://caixinhas.test')
    for (const [key, value] of Object.entries(opts.query ?? {})) {
      url.searchParams.set(key, value)
    }
    const headers: Record<string, string> = { Accept: 'application/json' }
    if (opts.token) headers.Authorization = `Bearer ${opts.token}`
    const init: RequestInit = { method: opts.method ?? 'GET', headers }
    if (opts.body !== undefined) {
      headers['Content-Type'] = 'application/json'
      init.body = JSON.stringify(opts.body)
    }

    const response = await handleApiV1(new Request(url, init), db)

    return {
      status: response.status,
      json: (await response.json()) as Record<string, unknown>,
    }
  }

  it('responde 401 sem Bearer ou com token inválido', async () => {
    for (const badToken of [null, 'cai_invalido']) {
      const res = await callApi({ path: '/api/v1/me', token: badToken })

      expect(res.status).toBe(401)
      expect(res.json).toEqual({
        ok: false,
        error: {
          code: 'UNAUTHENTICATED',
          message: 'Token inválido ou ausente',
        },
      })
    }
  })

  it('devolve o usuário autenticado em /me sem hash de senha', async () => {
    const res = await callApi({ path: '/api/v1/me', token })

    expect(res.status).toBe(200)
    expect(res.json).toEqual({
      ok: true,
      data: { user: { id: userId, email: expect.any(String) } },
    })
  })

  it('cria caixinha e lista com progresso, resumo e períodos', async () => {
    const name = faker.commerce.productName()
    const created = await callApi({
      method: 'POST',
      path: '/api/v1/caixinhas',
      token,
      body: {
        name,
        targetAmountCents: 185000,
        month: 6,
        year: 2026,
        observacao: 'pagar até dia 10',
      },
    })

    expect(created.status).toBe(200)
    const caixinha = (
      created.json.data as { caixinha: Record<string, unknown> }
    ).caixinha
    expect(caixinha).toMatchObject({
      name,
      targetAmountCents: 185000,
      month: 6,
      year: 2026,
      observacao: 'pagar até dia 10',
      savedCents: 0,
      remainingCents: 185000,
      percent: 0,
      completed: false,
    })

    const listed = await callApi({ path: '/api/v1/caixinhas', token })
    expect(listed.status).toBe(200)
    const data = listed.json.data as {
      caixinhas: Array<Record<string, unknown>>
      summary: Record<string, number>
      periods: Array<Record<string, unknown>>
    }
    expect(data.caixinhas).toHaveLength(1)
    expect(data.summary).toMatchObject({
      totalTargetCents: 185000,
      totalSavedCents: 0,
      totalPercent: 0,
    })
    expect(data.periods[0]).toMatchObject({
      key: '2026-06',
      label: 'Junho/2026',
      month: 6,
      year: 2026,
    })
  })

  it('grava, lista e limpa o dia de pagamento', async () => {
    const created = await callApi({
      method: 'POST',
      path: '/api/v1/caixinhas',
      token,
      body: {
        name: 'Aluguel',
        targetAmountCents: 160000,
        month: 2,
        year: 2026,
        paymentDay: 10,
      },
    })
    const caixinhaId = (created.json.data as { caixinha: { id: number } })
      .caixinha.id
    expect(
      (created.json.data as { caixinha: { paymentDay: number } }).caixinha
        .paymentDay,
    ).toBe(10)

    const listed = await callApi({ path: '/api/v1/caixinhas', token })
    expect(
      (
        listed.json.data as {
          caixinhas: Array<{ id: number; paymentDay: number | null }>
        }
      ).caixinhas.find((item) => item.id === caixinhaId)?.paymentDay,
    ).toBe(10)

    const cleared = await callApi({
      method: 'PATCH',
      path: `/api/v1/caixinhas/${caixinhaId}`,
      token,
      body: { paymentDay: null },
    })
    expect(cleared.status).toBe(200)
    expect(
      (cleared.json.data as { caixinha: { paymentDay: number | null } })
        .caixinha.paymentDay,
    ).toBeNull()

    const invalid = await callApi({
      method: 'PATCH',
      path: `/api/v1/caixinhas/${caixinhaId}`,
      token,
      body: { paymentDay: 31 },
    })
    expect(invalid.status).toBe(400)
    expect((invalid.json.error as { message: string }).message).toMatch(
      /Data de pagamento inválida: 31/,
    )
  })

  it('filtra listagem por mês e ano', async () => {
    await callApi({
      method: 'POST',
      path: '/api/v1/caixinhas',
      token,
      body: { name: 'Junho', targetAmountCents: 1000, month: 6, year: 2026 },
    })
    await callApi({
      method: 'POST',
      path: '/api/v1/caixinhas',
      token,
      body: { name: 'Julho', targetAmountCents: 2000, month: 7, year: 2026 },
    })

    const res = await callApi({
      path: '/api/v1/caixinhas',
      token,
      query: { month: '7', year: '2026' },
    })

    const data = res.json.data as { caixinhas: Array<{ name: string }> }
    expect(data.caixinhas.map((item) => item.name)).toEqual(['Julho'])
  })

  it('registra, altera e remove depósito atualizando o progresso', async () => {
    const created = await callApi({
      method: 'POST',
      path: '/api/v1/caixinhas',
      token,
      body: { name: 'Reserva', targetAmountCents: 10000, month: 6, year: 2026 },
    })
    const caixinhaId = (created.json.data as { caixinha: { id: number } })
      .caixinha.id

    const deposited = await callApi({
      method: 'POST',
      path: `/api/v1/caixinhas/${caixinhaId}/depositos`,
      token,
      body: { amountCents: 2500, day: 10, month: 6, year: 2026 },
    })
    expect(deposited.status).toBe(200)
    const depositoId = (deposited.json.data as { deposito: { id: number } })
      .deposito.id

    const ficha = await callApi({
      path: `/api/v1/caixinhas/${caixinhaId}`,
      token,
    })
    expect(ficha.status).toBe(200)
    const fichaData = ficha.json.data as {
      caixinha: Record<string, unknown>
      depositos: Array<Record<string, unknown>>
    }
    expect(fichaData.caixinha).toMatchObject({
      savedCents: 2500,
      remainingCents: 7500,
      percent: 25,
    })
    expect(fichaData.depositos).toHaveLength(1)

    const updated = await callApi({
      method: 'PATCH',
      path: `/api/v1/depositos/${depositoId}`,
      token,
      body: { amountCents: 4000, day: 15 },
    })
    expect(updated.status).toBe(200)
    expect(
      (updated.json.data as { deposito: Record<string, unknown> }).deposito,
    ).toMatchObject({ amountCents: 4000, day: 15, month: 6, year: 2026 })

    const deleted = await callApi({
      method: 'DELETE',
      path: `/api/v1/depositos/${depositoId}`,
      token,
    })
    expect(deleted.status).toBe(200)
    expect(deleted.json).toEqual({
      ok: true,
      data: { deleted: { id: depositoId } },
    })
  })

  it('atualiza parcialmente a caixinha e preserva campos não enviados', async () => {
    const created = await callApi({
      method: 'POST',
      path: '/api/v1/caixinhas',
      token,
      body: {
        name: 'Viagem',
        targetAmountCents: 50000,
        month: 6,
        year: 2026,
        observacao: 'agosto',
      },
    })
    const caixinhaId = (created.json.data as { caixinha: { id: number } })
      .caixinha.id

    const updated = await callApi({
      method: 'PATCH',
      path: `/api/v1/caixinhas/${caixinhaId}`,
      token,
      body: { targetAmountCents: 65000 },
    })

    expect(updated.status).toBe(200)
    expect(
      (updated.json.data as { caixinha: Record<string, unknown> }).caixinha,
    ).toMatchObject({
      name: 'Viagem',
      targetAmountCents: 65000,
      month: 6,
      year: 2026,
      observacao: 'agosto',
    })

    const removed = await callApi({
      method: 'DELETE',
      path: `/api/v1/caixinhas/${caixinhaId}`,
      token,
    })
    expect(removed.status).toBe(200)

    const missing = await callApi({
      path: `/api/v1/caixinhas/${caixinhaId}`,
      token,
    })
    expect(missing.status).toBe(404)
    expect(missing.json).toEqual({
      ok: false,
      error: { code: 'NOT_FOUND', message: 'Caixinha não encontrada' },
    })
  })

  it('clona período, reordena e pagina o histórico', async () => {
    const base = { targetAmountCents: 5000, month: 6, year: 2026 }
    const first = await callApi({
      method: 'POST',
      path: '/api/v1/caixinhas',
      token,
      body: { ...base, name: 'Aluguel' },
    })
    const second = await callApi({
      method: 'POST',
      path: '/api/v1/caixinhas',
      token,
      body: { ...base, name: 'Luz' },
    })
    const firstId = (first.json.data as { caixinha: { id: number } }).caixinha
      .id
    const secondId = (second.json.data as { caixinha: { id: number } }).caixinha
      .id

    const cloned = await callApi({
      method: 'POST',
      path: '/api/v1/caixinhas/clone',
      token,
      body: {
        sourceMonth: 6,
        sourceYear: 2026,
        targetMonth: 7,
        targetYear: 2026,
      },
    })
    expect(cloned.status).toBe(200)
    expect(cloned.json).toEqual({
      ok: true,
      data: { created: 2, skipped: 0 },
    })

    const reordered = await callApi({
      method: 'POST',
      path: '/api/v1/caixinhas/reorder',
      token,
      body: { month: 6, year: 2026, orderedIds: [secondId, firstId] },
    })
    expect(reordered.status).toBe(200)
    expect(
      (
        reordered.json.data as {
          caixinhas: Array<{ id: number; name: string }>
        }
      ).caixinhas.map((item) => item.name),
    ).toEqual(['Luz', 'Aluguel'])

    await callApi({
      method: 'POST',
      path: `/api/v1/caixinhas/${firstId}/depositos`,
      token,
      body: { amountCents: 1500, day: 5, month: 6, year: 2026 },
    })

    const historico = await callApi({
      path: '/api/v1/historico',
      token,
      query: { month: '6', year: '2026', page: '1' },
    })
    expect(historico.status).toBe(200)
    const page = historico.json.data as {
      items: Array<Record<string, unknown>>
      total: number
      page: number
      pageSize: number
      totalPages: number
    }
    expect(page.total).toBe(1)
    expect(page.page).toBe(1)
    expect(page.pageSize).toBe(10)
    expect(page.items[0]).toMatchObject({
      caixinhaId: firstId,
      caixinhaName: 'Aluguel',
      amountCents: 1500,
      day: 5,
    })
  })

  it('clona apenas os ids selecionados', async () => {
    const base = { targetAmountCents: 5000, month: 6, year: 2026 }
    const first = await callApi({
      method: 'POST',
      path: '/api/v1/caixinhas',
      token,
      body: { ...base, name: 'Aluguel' },
    })
    await callApi({
      method: 'POST',
      path: '/api/v1/caixinhas',
      token,
      body: { ...base, name: 'Luz' },
    })
    const firstId = (first.json.data as { caixinha: { id: number } }).caixinha
      .id

    const cloned = await callApi({
      method: 'POST',
      path: '/api/v1/caixinhas/clone',
      token,
      body: {
        sourceMonth: 6,
        sourceYear: 2026,
        targetMonth: 7,
        targetYear: 2026,
        caixinhaIds: [firstId],
      },
    })

    expect(cloned.status).toBe(200)
    expect(cloned.json).toEqual({
      ok: true,
      data: { created: 1, skipped: 0 },
    })

    const july = await callApi({
      path: '/api/v1/caixinhas',
      token,
      query: { month: '7', year: '2026' },
    })
    expect(
      (july.json.data as { caixinhas: Array<{ name: string }> }).caixinhas.map(
        (item) => item.name,
      ),
    ).toEqual(['Aluguel'])
  })

  it('repete caixinhas por vários meses pulando nomes existentes', async () => {
    const base = { targetAmountCents: 5000, month: 6, year: 2026 }
    await callApi({
      method: 'POST',
      path: '/api/v1/caixinhas',
      token,
      body: { ...base, name: 'Aluguel' },
    })
    await callApi({
      method: 'POST',
      path: '/api/v1/caixinhas',
      token,
      body: { ...base, name: 'Luz' },
    })
    await callApi({
      method: 'POST',
      path: '/api/v1/caixinhas',
      token,
      body: {
        name: 'aluguel',
        targetAmountCents: 1,
        month: 7,
        year: 2026,
      },
    })

    const repeated = await callApi({
      method: 'POST',
      path: '/api/v1/caixinhas/repeat',
      token,
      body: { sourceMonth: 6, sourceYear: 2026, months: 2 },
    })

    expect(repeated.status).toBe(200)
    expect(repeated.json).toEqual({
      ok: true,
      data: {
        created: 3,
        skipped: 1,
        months: [
          { month: 7, year: 2026, created: 1, skipped: 1 },
          { month: 8, year: 2026, created: 2, skipped: 0 },
        ],
      },
    })

    const august = await callApi({
      path: '/api/v1/caixinhas',
      token,
      query: { month: '8', year: '2026' },
    })
    expect(
      (
        august.json.data as { caixinhas: Array<{ name: string }> }
      ).caixinhas.map((item) => item.name),
    ).toEqual(['Aluguel', 'Luz'])
  })

  it('recusa repetição com quantidade de meses inválida', async () => {
    const res = await callApi({
      method: 'POST',
      path: '/api/v1/caixinhas/repeat',
      token,
      body: { sourceMonth: 6, sourceYear: 2026, months: 0 },
    })

    expect(res.status).toBe(400)
    expect((res.json.error as { code: string }).code).toBe('VALIDATION')
  })

  it('calcula resumo geral e filtrado por período', async () => {
    for (const month of [6, 7]) {
      await callApi({
        method: 'POST',
        path: '/api/v1/caixinhas',
        token,
        body: {
          name: `Meta ${month}`,
          targetAmountCents: 10000,
          month,
          year: 2026,
        },
      })
    }
    const listed = await callApi({
      path: '/api/v1/caixinhas',
      token,
      query: { month: '6', year: '2026' },
    })
    const caixinhaId = (
      listed.json.data as { caixinhas: Array<{ id: number }> }
    ).caixinhas[0].id
    await callApi({
      method: 'POST',
      path: `/api/v1/caixinhas/${caixinhaId}/depositos`,
      token,
      body: { amountCents: 2500, day: 10, month: 6, year: 2026 },
    })

    const all = await callApi({ path: '/api/v1/resumo', token })
    expect(all.status).toBe(200)
    const allData = all.json.data as {
      summary: Record<string, number>
      periods: Array<{ key: string }>
    }
    expect(allData.summary).toMatchObject({
      totalTargetCents: 20000,
      totalSavedCents: 2500,
    })
    expect(allData.periods.map((period) => period.key)).toEqual([
      '2026-07',
      '2026-06',
    ])

    const filtered = await callApi({
      path: '/api/v1/resumo',
      token,
      query: { month: '6', year: '2026' },
    })
    const filteredData = filtered.json.data as {
      summary: Record<string, number>
      periods: Array<Record<string, unknown>>
    }
    expect(filteredData.summary).toMatchObject({
      totalTargetCents: 10000,
      totalSavedCents: 2500,
      totalPercent: 25,
    })
    expect(filteredData.periods).toHaveLength(1)
  })

  it('isola os dados por usuário do token', async () => {
    const created = await callApi({
      method: 'POST',
      path: '/api/v1/caixinhas',
      token,
      body: { name: 'Privada', targetAmountCents: 1000, month: 6, year: 2026 },
    })
    const caixinhaId = (created.json.data as { caixinha: { id: number } })
      .caixinha.id

    const other = await createUserSession(db)

    const list = await callApi({
      path: '/api/v1/caixinhas',
      token: other.token,
    })
    expect((list.json.data as { caixinhas: unknown[] }).caixinhas).toHaveLength(
      0,
    )

    const ficha = await callApi({
      path: `/api/v1/caixinhas/${caixinhaId}`,
      token: other.token,
    })
    expect(ficha.status).toBe(404)

    const deposit = await callApi({
      method: 'POST',
      path: `/api/v1/caixinhas/${caixinhaId}/depositos`,
      token: other.token,
      body: { amountCents: 100, day: 1, month: 6, year: 2026 },
    })
    expect(deposit.status).toBe(404)
  })

  it('valida id, corpo e datas inválidas com 400', async () => {
    const invalidId = await callApi({
      path: '/api/v1/caixinhas/abc',
      token,
    })
    expect(invalidId.status).toBe(400)
    expect(invalidId.json).toEqual({
      ok: false,
      error: {
        code: 'VALIDATION',
        message: 'id inválido: abc (esperado inteiro positivo)',
      },
    })

    const invalidMonth = await callApi({
      method: 'POST',
      path: '/api/v1/caixinhas',
      token,
      body: { name: 'X', targetAmountCents: 100, month: 13, year: 2026 },
    })
    expect(invalidMonth.status).toBe(400)
    expect((invalidMonth.json.error as { code: string }).code).toBe(
      'VALIDATION',
    )

    const emptyPatch = await callApi({
      method: 'PATCH',
      path: '/api/v1/caixinhas/1',
      token,
      body: {},
    })
    expect(emptyPatch.status).toBe(400)
    expect(emptyPatch.json).toEqual({
      ok: false,
      error: {
        code: 'VALIDATION',
        message: 'Informe ao menos um campo para atualizar',
      },
    })

    const created = await callApi({
      method: 'POST',
      path: '/api/v1/caixinhas',
      token,
      body: { name: 'Data', targetAmountCents: 100, month: 6, year: 2026 },
    })
    const caixinhaId = (created.json.data as { caixinha: { id: number } })
      .caixinha.id
    const invalidDate = await callApi({
      method: 'POST',
      path: `/api/v1/caixinhas/${caixinhaId}/depositos`,
      token,
      body: { amountCents: 100, day: 31, month: 2, year: 2026 },
    })
    expect(invalidDate.status).toBe(400)
    expect(invalidDate.json).toEqual({
      ok: false,
      error: { code: 'VALIDATION', message: 'Data inválida' },
    })
  })

  it('devolve 404 para rota desconhecida e 400 para método não suportado', async () => {
    const unknown = await callApi({ path: '/api/v1/desconhecido', token })
    expect(unknown.status).toBe(404)
    expect(unknown.json).toEqual({
      ok: false,
      error: { code: 'NOT_FOUND', message: 'rota não encontrada' },
    })

    const wrongMethod = await callApi({
      method: 'PUT',
      path: '/api/v1/caixinhas',
      token,
    })
    expect(wrongMethod.status).toBe(400)
    expect(wrongMethod.json).toEqual({
      ok: false,
      error: {
        code: 'VALIDATION',
        message: 'método PUT não suportado em /api/v1/caixinhas',
      },
    })
  })
})
