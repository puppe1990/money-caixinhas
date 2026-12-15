import { faker } from '@faker-js/faker'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'

import type { TestDatabase } from '#/db/test-db'
import { caixinhas, depositos } from '#/db/schema'
import { createUser } from '#/lib/auth/repository'
import {
  addDeposito,
  clonePeriodoCaixinhas,
  createCaixinha,
  deleteCaixinha,
  listCaixinhasWithProgress,
  listHistoricoTransacoes,
  reorderCaixinhas,
  repeatPeriodoCaixinhas,
  updateCaixinha,
  updateDeposito,
  deleteDeposito,
} from './repository'

faker.seed(20261215)

async function createTestUser(db: TestDatabase, email: string) {
  const user = await createUser(db, {
    email,
    password: 'senha-segura',
  })

  return user.id
}

describe('caixinhas repository', () => {
  let db: TestDatabase
  let userId: number

  beforeEach(async () => {
    const { createTestDb } = await import('#/db/test-db')
    db = await createTestDb()
    userId = await createTestUser(db, 'matheus.puppe@gmail.com')
  })

  afterEach(async () => {
    await db.close()
  })

  it('cria caixinha com meta para um período mês/ano', async () => {
    const caixinha = await createCaixinha(db, userId, {
      name: 'Viagem',
      targetAmountCents: 50000,
      month: 6,
      year: 2026,
    })

    expect(caixinha).toMatchObject({
      name: 'Viagem',
      targetAmountCents: 50000,
      month: 6,
      year: 2026,
      userId,
    })

    const rows = await db.select().from(caixinhas)
    expect(rows).toHaveLength(1)
  })

  it('registra depósito com dia/mês/ano e soma progresso', async () => {
    const caixinha = await createCaixinha(db, userId, {
      name: 'Reserva',
      targetAmountCents: 10000,
      month: 6,
      year: 2026,
    })

    await addDeposito(db, userId, {
      caixinhaId: caixinha.id,
      amountCents: 2500,
      day: 10,
      month: 6,
      year: 2026,
    })

    await addDeposito(db, userId, {
      caixinhaId: caixinha.id,
      amountCents: 1500,
      day: 20,
      month: 6,
      year: 2026,
    })

    const depositRows = await db
      .select()
      .from(depositos)
      .where(eq(depositos.caixinhaId, caixinha.id))

    expect(depositRows).toHaveLength(2)
    expect(depositRows[0]).toMatchObject({ day: 10, month: 6, year: 2026 })

    const list = await listCaixinhasWithProgress(db, userId)
    expect(list[0].savedCents).toBe(4000)
    expect(list[0].percent).toBe(40)
  })

  it('lista caixinhas separadas por mês/ano com progresso', async () => {
    await createCaixinha(db, userId, {
      name: 'Março A',
      targetAmountCents: 10000,
      month: 3,
      year: 2026,
    })
    await createCaixinha(db, userId, {
      name: 'Junho A',
      targetAmountCents: 20000,
      month: 6,
      year: 2026,
    })

    const list = await listCaixinhasWithProgress(db, userId)

    expect(list).toHaveLength(2)
    expect(list.map((item) => `${item.month}/${item.year}`)).toEqual([
      '3/2026',
      '6/2026',
    ])
  })

  it('lista apenas caixinhas do usuário autenticado', async () => {
    const otherUserId = await createTestUser(db, 'outro@gmail.com')

    await createCaixinha(db, userId, {
      name: 'Minha caixinha',
      targetAmountCents: 10000,
      month: 6,
      year: 2026,
    })
    await createCaixinha(db, otherUserId, {
      name: 'Caixinha de outro usuário',
      targetAmountCents: 20000,
      month: 6,
      year: 2026,
    })

    const list = await listCaixinhasWithProgress(db, userId)

    expect(list).toHaveLength(1)
    expect(list[0].name).toBe('Minha caixinha')
  })

  it('atualiza nome, meta e período da caixinha', async () => {
    const caixinha = await createCaixinha(db, userId, {
      name: 'Viagem',
      targetAmountCents: 10000,
      month: 3,
      year: 2026,
    })

    const updated = await updateCaixinha(db, userId, caixinha.id, {
      name: 'Viagem Europa',
      targetAmountCents: 25000,
      month: 7,
      year: 2026,
    })

    expect(updated).toMatchObject({
      id: caixinha.id,
      name: 'Viagem Europa',
      targetAmountCents: 25000,
      month: 7,
      year: 2026,
    })

    const list = await listCaixinhasWithProgress(db, userId)
    expect(list[0]).toMatchObject({
      name: 'Viagem Europa',
      targetAmountCents: 25000,
      month: 7,
      year: 2026,
    })
  })

  it('impede atualização de caixinha de outro usuário', async () => {
    const otherUserId = await createTestUser(db, 'outro@gmail.com')
    const caixinha = await createCaixinha(db, otherUserId, {
      name: 'Privada',
      targetAmountCents: 10000,
      month: 6,
      year: 2026,
    })

    await expect(
      updateCaixinha(db, userId, caixinha.id, {
        name: 'Invadida',
        targetAmountCents: 1,
        month: 6,
        year: 2026,
      }),
    ).rejects.toThrow('Caixinha não encontrada')
  })

  it('exclui caixinha e seus depósitos em cascata', async () => {
    const caixinha = await createCaixinha(db, userId, {
      name: 'Reserva',
      targetAmountCents: 5000,
      month: 6,
      year: 2026,
    })

    await addDeposito(db, userId, {
      caixinhaId: caixinha.id,
      amountCents: 1000,
      day: 5,
      month: 6,
      year: 2026,
    })

    await deleteCaixinha(db, userId, caixinha.id)

    const caixinhaRows = await db.select().from(caixinhas)
    const depositoRows = await db.select().from(depositos)

    expect(caixinhaRows).toHaveLength(0)
    expect(depositoRows).toHaveLength(0)
  })

  it('lança erro ao atualizar caixinha inexistente', async () => {
    await expect(
      updateCaixinha(db, userId, 999, {
        name: 'Teste',
        targetAmountCents: 1000,
        month: 1,
        year: 2026,
      }),
    ).rejects.toThrow('Caixinha não encontrada')
  })

  it('lança erro ao excluir caixinha inexistente', async () => {
    await expect(deleteCaixinha(db, userId, 999)).rejects.toThrow(
      'Caixinha não encontrada',
    )
  })

  it('atualiza valor, data e caixinha da transação', async () => {
    const caixinhaA = await createCaixinha(db, userId, {
      name: 'Reserva',
      targetAmountCents: 10000,
      month: 6,
      year: 2026,
    })
    const caixinhaB = await createCaixinha(db, userId, {
      name: 'Viagem',
      targetAmountCents: 20000,
      month: 6,
      year: 2026,
    })

    const deposito = await addDeposito(db, userId, {
      caixinhaId: caixinhaA.id,
      amountCents: 1000,
      day: 5,
      month: 6,
      year: 2026,
    })

    const updated = await updateDeposito(db, userId, deposito.id, {
      caixinhaId: caixinhaB.id,
      amountCents: 3500,
      day: 15,
      month: 7,
      year: 2026,
    })

    expect(updated).toMatchObject({
      id: deposito.id,
      caixinhaId: caixinhaB.id,
      amountCents: 3500,
      day: 15,
      month: 7,
      year: 2026,
    })

    const list = await listCaixinhasWithProgress(db, userId)
    const reserva = list.find((item) => item.id === caixinhaA.id)
    const viagem = list.find((item) => item.id === caixinhaB.id)

    expect(reserva?.savedCents).toBe(0)
    expect(viagem?.savedCents).toBe(3500)

    const historico = await listHistoricoTransacoes(db, userId, {
      month: 7,
      year: 2026,
      page: 1,
    })
    expect(historico.items[0]).toMatchObject({
      caixinhaId: caixinhaB.id,
      caixinhaName: 'Viagem',
      amountCents: 3500,
      day: 15,
      month: 7,
      year: 2026,
    })
  })

  it('lança erro ao atualizar transação inexistente', async () => {
    await expect(
      updateDeposito(db, userId, 999, {
        caixinhaId: 1,
        amountCents: 1000,
        day: 1,
        month: 6,
        year: 2026,
      }),
    ).rejects.toThrow('Transação não encontrada')
  })

  it('reordena caixinhas dentro do mesmo período', async () => {
    const primeira = await createCaixinha(db, userId, {
      name: 'A',
      targetAmountCents: 1000,
      month: 6,
      year: 2026,
    })
    const segunda = await createCaixinha(db, userId, {
      name: 'B',
      targetAmountCents: 2000,
      month: 6,
      year: 2026,
    })
    const terceira = await createCaixinha(db, userId, {
      name: 'C',
      targetAmountCents: 3000,
      month: 6,
      year: 2026,
    })

    await reorderCaixinhas(db, userId, {
      month: 6,
      year: 2026,
      orderedIds: [terceira.id, primeira.id, segunda.id],
    })

    const list = await listCaixinhasWithProgress(db, userId)
    expect(list.map((item) => item.name)).toEqual(['C', 'A', 'B'])
  })

  it('exclui transação e atualiza progresso da caixinha', async () => {
    const caixinha = await createCaixinha(db, userId, {
      name: 'Reserva',
      targetAmountCents: 10000,
      month: 6,
      year: 2026,
    })

    const deposito = await addDeposito(db, userId, {
      caixinhaId: caixinha.id,
      amountCents: 2500,
      day: 10,
      month: 6,
      year: 2026,
    })

    await deleteDeposito(db, userId, deposito.id)

    const depositRows = await db.select().from(depositos)
    const list = await listCaixinhasWithProgress(db, userId)
    const historico = await listHistoricoTransacoes(db, userId, {
      month: 6,
      year: 2026,
      page: 1,
    })

    expect(depositRows).toHaveLength(0)
    expect(list[0].savedCents).toBe(0)
    expect(historico.total).toBe(0)
    expect(historico.items).toHaveLength(0)
  })

  it('lista histórico de transações apenas do mês informado', async () => {
    const caixinhaJunho = await createCaixinha(db, userId, {
      name: 'Reserva',
      targetAmountCents: 10000,
      month: 6,
      year: 2026,
    })
    const caixinhaJulho = await createCaixinha(db, userId, {
      name: 'Viagem',
      targetAmountCents: 20000,
      month: 7,
      year: 2026,
    })

    await addDeposito(db, userId, {
      caixinhaId: caixinhaJunho.id,
      amountCents: 1000,
      day: 5,
      month: 6,
      year: 2026,
    })
    await addDeposito(db, userId, {
      caixinhaId: caixinhaJulho.id,
      amountCents: 2000,
      day: 10,
      month: 7,
      year: 2026,
    })

    const historicoJunho = await listHistoricoTransacoes(db, userId, {
      month: 6,
      year: 2026,
      page: 1,
    })
    const historicoJulho = await listHistoricoTransacoes(db, userId, {
      month: 7,
      year: 2026,
      page: 1,
    })

    expect(historicoJunho.items).toHaveLength(1)
    expect(historicoJunho.items[0]).toMatchObject({
      caixinhaName: 'Reserva',
      amountCents: 1000,
      month: 6,
      year: 2026,
    })
    expect(historicoJulho.items).toHaveLength(1)
    expect(historicoJulho.items[0]).toMatchObject({
      caixinhaName: 'Viagem',
      amountCents: 2000,
      month: 7,
      year: 2026,
    })
  })

  it('pagina histórico de transações', async () => {
    const caixinha = await createCaixinha(db, userId, {
      name: 'Reserva',
      targetAmountCents: 100000,
      month: 6,
      year: 2026,
    })

    for (let day = 1; day <= 12; day += 1) {
      await addDeposito(db, userId, {
        caixinhaId: caixinha.id,
        amountCents: day * 100,
        day,
        month: 6,
        year: 2026,
      })
    }

    const primeiraPagina = await listHistoricoTransacoes(db, userId, {
      month: 6,
      year: 2026,
      page: 1,
    })
    const segundaPagina = await listHistoricoTransacoes(db, userId, {
      month: 6,
      year: 2026,
      page: 2,
    })
    const paginaInexistente = await listHistoricoTransacoes(db, userId, {
      month: 6,
      year: 2026,
      page: 99,
    })

    expect(primeiraPagina).toMatchObject({
      total: 12,
      page: 1,
      pageSize: 10,
      totalPages: 2,
    })
    expect(primeiraPagina.items).toHaveLength(10)
    expect(primeiraPagina.items[0]).toMatchObject({ day: 12 })
    expect(segundaPagina).toMatchObject({
      total: 12,
      page: 2,
      pageSize: 10,
      totalPages: 2,
    })
    expect(segundaPagina.items).toHaveLength(2)
    expect(segundaPagina.items[0]).toMatchObject({ day: 2 })
    expect(paginaInexistente.page).toBe(2)
    expect(paginaInexistente.items).toHaveLength(2)
  })

  it('lança erro ao excluir transação inexistente', async () => {
    await expect(deleteDeposito(db, userId, 999)).rejects.toThrow(
      'Transação não encontrada',
    )
  })
})

describe('clone de período', () => {
  let db: TestDatabase
  let userId: number

  beforeEach(async () => {
    const { createTestDb } = await import('#/db/test-db')
    db = await createTestDb()
    userId = await createTestUser(db, 'clone@test.com')
  })

  afterEach(async () => {
    await db.close()
  })

  async function listPeriod(month: number, year: number) {
    const list = await listCaixinhasWithProgress(db, userId)
    return list.filter(
      (caixinha) => caixinha.month === month && caixinha.year === year,
    )
  }

  it('copia metas, observação e ordem para o período de destino', async () => {
    const viagem = await createCaixinha(db, userId, {
      name: 'Viagem',
      targetAmountCents: 50000,
      month: 6,
      year: 2026,
      observacao: 'Férias de julho',
    })
    await createCaixinha(db, userId, {
      name: 'Reserva',
      targetAmountCents: 20000,
      month: 6,
      year: 2026,
    })

    await addDeposito(db, userId, {
      caixinhaId: viagem.id,
      amountCents: 15000,
      day: 10,
      month: 6,
      year: 2026,
    })

    const result = await clonePeriodoCaixinhas(db, userId, {
      sourceMonth: 6,
      sourceYear: 2026,
      targetMonth: 7,
      targetYear: 2026,
    })

    expect(result).toEqual({ created: 2, skipped: 0 })

    const destino = await listPeriod(7, 2026)
    expect(destino.map((caixinha) => caixinha.name)).toEqual([
      'Viagem',
      'Reserva',
    ])
    expect(destino[0]).toMatchObject({
      targetAmountCents: 50000,
      observacao: 'Férias de julho',
      savedCents: 0,
      percent: 0,
      completed: false,
    })

    const origem = await listPeriod(6, 2026)
    expect(origem.find((caixinha) => caixinha.name === 'Viagem')).toMatchObject(
      {
        savedCents: 15000,
      },
    )

    const depositRows = await db.select().from(depositos)
    expect(depositRows).toHaveLength(1)
  })

  it('ignora caixinhas que já existem no destino', async () => {
    await createCaixinha(db, userId, {
      name: 'Viagem',
      targetAmountCents: 50000,
      month: 6,
      year: 2026,
    })
    await createCaixinha(db, userId, {
      name: 'Reserva',
      targetAmountCents: 20000,
      month: 6,
      year: 2026,
    })
    await createCaixinha(db, userId, {
      name: 'viagem',
      targetAmountCents: 99999,
      month: 7,
      year: 2026,
    })

    const result = await clonePeriodoCaixinhas(db, userId, {
      sourceMonth: 6,
      sourceYear: 2026,
      targetMonth: 7,
      targetYear: 2026,
    })

    expect(result).toEqual({ created: 1, skipped: 1 })

    const destino = await listPeriod(7, 2026)
    expect(destino).toHaveLength(2)
    expect(destino.map((caixinha) => caixinha.name)).toEqual([
      'viagem',
      'Reserva',
    ])
    expect(destino[0].targetAmountCents).toBe(99999)
  })

  it('adiciona as caixinhas clonadas no fim da ordem do destino', async () => {
    await createCaixinha(db, userId, {
      name: 'Viagem',
      targetAmountCents: 50000,
      month: 6,
      year: 2026,
    })
    await createCaixinha(db, userId, {
      name: 'Reserva',
      targetAmountCents: 20000,
      month: 7,
      year: 2026,
    })

    await clonePeriodoCaixinhas(db, userId, {
      sourceMonth: 6,
      sourceYear: 2026,
      targetMonth: 7,
      targetYear: 2026,
    })

    const destino = await listPeriod(7, 2026)
    expect(destino.map((caixinha) => caixinha.name)).toEqual([
      'Reserva',
      'Viagem',
    ])
  })

  it('clona apenas as caixinhas selecionadas', async () => {
    const viagem = await createCaixinha(db, userId, {
      name: 'Viagem',
      targetAmountCents: 50000,
      month: 6,
      year: 2026,
    })
    await createCaixinha(db, userId, {
      name: 'Reserva',
      targetAmountCents: 20000,
      month: 6,
      year: 2026,
    })

    const result = await clonePeriodoCaixinhas(db, userId, {
      sourceMonth: 6,
      sourceYear: 2026,
      targetMonth: 7,
      targetYear: 2026,
      caixinhaIds: [viagem.id],
    })

    expect(result).toEqual({ created: 1, skipped: 0 })

    const destino = await listPeriod(7, 2026)
    expect(destino.map((caixinha) => caixinha.name)).toEqual(['Viagem'])
  })

  it('lança erro quando nenhuma caixinha selecionada pertence ao período', async () => {
    await createCaixinha(db, userId, {
      name: 'Viagem',
      targetAmountCents: 50000,
      month: 6,
      year: 2026,
    })

    await expect(
      clonePeriodoCaixinhas(db, userId, {
        sourceMonth: 6,
        sourceYear: 2026,
        targetMonth: 7,
        targetYear: 2026,
        caixinhaIds: [999999],
      }),
    ).rejects.toThrow('Nenhuma caixinha selecionada')
  })

  it('lança erro quando o período de origem está vazio', async () => {
    await expect(
      clonePeriodoCaixinhas(db, userId, {
        sourceMonth: 6,
        sourceYear: 2026,
        targetMonth: 7,
        targetYear: 2026,
      }),
    ).rejects.toThrow('Nenhuma caixinha no período de origem')
  })

  it('não clona caixinhas de outro usuário', async () => {
    const otherUserId = await createTestUser(db, 'outro-clone@test.com')

    await createCaixinha(db, otherUserId, {
      name: 'Privada',
      targetAmountCents: 10000,
      month: 6,
      year: 2026,
    })

    await expect(
      clonePeriodoCaixinhas(db, userId, {
        sourceMonth: 6,
        sourceYear: 2026,
        targetMonth: 7,
        targetYear: 2026,
      }),
    ).rejects.toThrow('Nenhuma caixinha no período de origem')

    expect(await listPeriod(7, 2026)).toHaveLength(0)
  })
})

describe('observacao da caixinha', () => {
  let db: TestDatabase
  let userId: number

  beforeEach(async () => {
    const { createTestDb } = await import('#/db/test-db')
    db = await createTestDb()
    userId = await createTestUser(db, 'observacao@test.com')
  })

  afterEach(async () => {
    await db.close()
  })

  it('cria caixinha com observação', async () => {
    const caixinha = await createCaixinha(db, userId, {
      name: 'Viagem',
      targetAmountCents: 50000,
      month: 6,
      year: 2026,
      observacao: 'Reserva para férias',
    })

    expect(caixinha.observacao).toBe('Reserva para férias')
  })

  it('atualiza observação da caixinha', async () => {
    const caixinha = await createCaixinha(db, userId, {
      name: 'Viagem',
      targetAmountCents: 50000,
      month: 6,
      year: 2026,
      observacao: 'Texto antigo',
    })

    const updated = await updateCaixinha(db, userId, caixinha.id, {
      name: 'Viagem',
      targetAmountCents: 50000,
      month: 6,
      year: 2026,
      observacao: 'Texto novo',
    })

    expect(updated.observacao).toBe('Texto novo')
  })

  it('lista caixinhas com observação no progresso', async () => {
    await createCaixinha(db, userId, {
      name: 'Com nota',
      targetAmountCents: 10000,
      month: 6,
      year: 2026,
      observacao: 'Lembrete importante',
    })

    await createCaixinha(db, userId, {
      name: 'Sem nota',
      targetAmountCents: 10000,
      month: 6,
      year: 2026,
    })

    const rows = await listCaixinhasWithProgress(db, userId)

    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: 'Com nota',
          observacao: 'Lembrete importante',
        }),
        expect.objectContaining({
          name: 'Sem nota',
          observacao: null,
        }),
      ]),
    )
  })

  it('repete caixinhas por vários meses pulando nomes existentes', async () => {
    const [aluguel, luz] = faker.helpers.uniqueArray(
      () => faker.commerce.productName(),
      2,
    )

    await createCaixinha(db, userId, {
      name: aluguel,
      targetAmountCents: 160000,
      month: 6,
      year: 2026,
      observacao: 'fixo',
    })
    await createCaixinha(db, userId, {
      name: luz,
      targetAmountCents: 12000,
      month: 6,
      year: 2026,
    })
    await createCaixinha(db, userId, {
      name: aluguel.toLowerCase(),
      targetAmountCents: 1,
      month: 7,
      year: 2026,
    })

    const result = await repeatPeriodoCaixinhas(db, userId, {
      sourceMonth: 6,
      sourceYear: 2026,
      months: 2,
    })

    expect(result).toEqual({
      created: 3,
      skipped: 1,
      months: [
        { month: 7, year: 2026, created: 1, skipped: 1 },
        { month: 8, year: 2026, created: 2, skipped: 0 },
      ],
    })

    const rows = await listCaixinhasWithProgress(db, userId)
    const july = rows
      .filter((row) => row.month === 7)
      .map((row) => row.name)
      .sort()
    const august = rows
      .filter((row) => row.month === 8)
      .map((row) => row.name)
      .sort()

    expect(july).toEqual([aluguel.toLowerCase(), luz].sort())
    expect(august).toEqual([aluguel, luz].sort())
  })

  it('recusa repetição com quantidade de meses inválida', async () => {
    await expect(
      repeatPeriodoCaixinhas(db, userId, {
        sourceMonth: 6,
        sourceYear: 2026,
        months: 0,
      }),
    ).rejects.toThrow('Quantidade de meses inválida: 0 (esperado 1 a 24)')
  })
})

describe('dia de pagamento da caixinha', () => {
  let db: TestDatabase
  let userId: number

  beforeEach(async () => {
    const { createTestDb } = await import('#/db/test-db')
    db = await createTestDb()
    userId = await createTestUser(db, 'pagamento@test.com')
  })

  afterEach(async () => {
    await db.close()
  })

  it('cria e lista caixinha com dia de pagamento', async () => {
    await createCaixinha(db, userId, {
      name: 'Aluguel',
      targetAmountCents: 160000,
      month: 6,
      year: 2026,
      paymentDay: 10,
    })

    const rows = await listCaixinhasWithProgress(db, userId)

    expect(rows[0]).toMatchObject({ name: 'Aluguel', paymentDay: 10 })
  })

  it('atualiza e limpa o dia de pagamento', async () => {
    const caixinha = await createCaixinha(db, userId, {
      name: 'Aluguel',
      targetAmountCents: 160000,
      month: 6,
      year: 2026,
      paymentDay: 10,
    })

    const updated = await updateCaixinha(db, userId, caixinha.id, {
      name: 'Aluguel',
      targetAmountCents: 160000,
      month: 6,
      year: 2026,
      paymentDay: 20,
    })
    expect(updated.paymentDay).toBe(20)

    const cleared = await updateCaixinha(db, userId, caixinha.id, {
      name: 'Aluguel',
      targetAmountCents: 160000,
      month: 6,
      year: 2026,
      paymentDay: null,
    })
    expect(cleared.paymentDay).toBeNull()
  })

  it('recusa dia de pagamento que não existe no mês', async () => {
    await expect(
      createCaixinha(db, userId, {
        name: 'Fevereiro',
        targetAmountCents: 10000,
        month: 2,
        year: 2026,
        paymentDay: 31,
      }),
    ).rejects.toThrow('Data de pagamento inválida: 31 (esperado 1 a 28)')
  })

  it('clona mantendo o dia e ajustando para o último dia do mês destino', async () => {
    await createCaixinha(db, userId, {
      name: 'Assinatura',
      targetAmountCents: 3000,
      month: 1,
      year: 2027,
      paymentDay: 31,
    })

    await clonePeriodoCaixinhas(db, userId, {
      sourceMonth: 1,
      sourceYear: 2027,
      targetMonth: 2,
      targetYear: 2027,
    })

    const destination = await listCaixinhasWithProgress(db, userId)
    const february = destination.find(
      (caixinha) => caixinha.month === 2 && caixinha.year === 2027,
    )

    expect(february?.paymentDay).toBe(28)
  })
})
