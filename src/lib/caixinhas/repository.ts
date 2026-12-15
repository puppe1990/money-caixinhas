import { and, asc, desc, eq, sql } from 'drizzle-orm'
import type { LibSQLDatabase } from 'drizzle-orm/libsql'

import { caixinhas, depositos } from '#/db/schema'
import type * as schema from '#/db/schema'

import {
  calculateProgress,
  caixinhaNameKey,
  daysInMonth,
  HISTORICO_PAGE_SIZE,
  shiftPeriod,
  validateDepositDate,
} from './domain'
import type { CaixinhaProgress, HistoricoTransacoesPage } from './types'

type Database = LibSQLDatabase<typeof schema>

function normalizeObservacao(value: string | null | undefined) {
  if (value == null) {
    return null
  }

  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

function normalizePaymentDay(
  value: number | null | undefined,
  month: number,
  year: number,
) {
  if (value == null) {
    return null
  }

  const maxDay = daysInMonth(month, year)
  if (!Number.isInteger(value) || value < 1 || value > maxDay) {
    throw new Error(
      `Data de pagamento inválida: ${value} (esperado 1 a ${maxDay})`,
    )
  }

  return value
}

function clampPaymentDay(
  value: number | null | undefined,
  month: number,
  year: number,
) {
  if (value == null) {
    return null
  }

  return Math.min(value, daysInMonth(month, year))
}

export async function getCaixinhaForUser(
  db: Database,
  userId: number,
  caixinhaId: number,
) {
  const [row] = await db
    .select()
    .from(caixinhas)
    .where(and(eq(caixinhas.id, caixinhaId), eq(caixinhas.userId, userId)))

  if (!row) {
    throw new Error('Caixinha não encontrada')
  }

  return row
}

export async function getDepositoForUser(
  db: Database,
  userId: number,
  depositoId: number,
) {
  const [row] = await db
    .select({ deposito: depositos })
    .from(depositos)
    .innerJoin(caixinhas, eq(depositos.caixinhaId, caixinhas.id))
    .where(and(eq(depositos.id, depositoId), eq(caixinhas.userId, userId)))

  if (!row) {
    throw new Error('Transação não encontrada')
  }

  return row.deposito
}

export async function createCaixinha(
  db: Database,
  userId: number,
  input: {
    name: string
    targetAmountCents: number
    month: number
    year: number
    observacao?: string | null
    paymentDay?: number | null
  },
) {
  const [orderRow] = await db
    .select({
      maxOrder: sql<number>`coalesce(max(${caixinhas.sortOrder}), -1)`,
    })
    .from(caixinhas)
    .where(
      and(
        eq(caixinhas.userId, userId),
        eq(caixinhas.month, input.month),
        eq(caixinhas.year, input.year),
      ),
    )

  const [created] = await db
    .insert(caixinhas)
    .values({
      userId,
      name: input.name.trim(),
      targetAmountCents: input.targetAmountCents,
      month: input.month,
      year: input.year,
      sortOrder: (orderRow?.maxOrder ?? -1) + 1,
      observacao: normalizeObservacao(input.observacao),
      paymentDay: normalizePaymentDay(
        input.paymentDay,
        input.month,
        input.year,
      ),
    })
    .returning()

  return created
}

export async function addDeposito(
  db: Database,
  userId: number,
  input: {
    caixinhaId: number
    amountCents: number
    day: number
    month: number
    year: number
  },
) {
  await getCaixinhaForUser(db, userId, input.caixinhaId)

  validateDepositDate({
    day: input.day,
    month: input.month,
    year: input.year,
  })

  const [created] = await db
    .insert(depositos)
    .values({
      caixinhaId: input.caixinhaId,
      amountCents: input.amountCents,
      day: input.day,
      month: input.month,
      year: input.year,
    })
    .returning()

  return created
}

export async function updateDeposito(
  db: Database,
  userId: number,
  id: number,
  input: {
    caixinhaId: number
    amountCents: number
    day: number
    month: number
    year: number
  },
) {
  await getDepositoForUser(db, userId, id)
  await getCaixinhaForUser(db, userId, input.caixinhaId)

  validateDepositDate({
    day: input.day,
    month: input.month,
    year: input.year,
  })

  const [updated] = await db
    .update(depositos)
    .set({
      caixinhaId: input.caixinhaId,
      amountCents: input.amountCents,
      day: input.day,
      month: input.month,
      year: input.year,
    })
    .where(eq(depositos.id, id))
    .returning()

  if (!updated) {
    throw new Error('Transação não encontrada')
  }

  return updated
}

export async function deleteDeposito(db: Database, userId: number, id: number) {
  await getDepositoForUser(db, userId, id)

  const [deleted] = await db
    .delete(depositos)
    .where(eq(depositos.id, id))
    .returning()

  if (!deleted) {
    throw new Error('Transação não encontrada')
  }

  return deleted
}

export async function updateCaixinha(
  db: Database,
  userId: number,
  id: number,
  input: {
    name: string
    targetAmountCents: number
    month: number
    year: number
    observacao?: string | null
    paymentDay?: number | null
  },
) {
  await getCaixinhaForUser(db, userId, id)

  const [updated] = await db
    .update(caixinhas)
    .set({
      name: input.name.trim(),
      targetAmountCents: input.targetAmountCents,
      month: input.month,
      year: input.year,
      observacao: normalizeObservacao(input.observacao),
      paymentDay: normalizePaymentDay(
        input.paymentDay,
        input.month,
        input.year,
      ),
    })
    .where(and(eq(caixinhas.id, id), eq(caixinhas.userId, userId)))
    .returning()

  if (!updated) {
    throw new Error('Caixinha não encontrada')
  }

  return updated
}

export async function deleteCaixinha(db: Database, userId: number, id: number) {
  await getCaixinhaForUser(db, userId, id)

  const [deleted] = await db
    .delete(caixinhas)
    .where(and(eq(caixinhas.id, id), eq(caixinhas.userId, userId)))
    .returning()

  if (!deleted) {
    throw new Error('Caixinha não encontrada')
  }

  return deleted
}

export async function reorderCaixinhas(
  db: Database,
  userId: number,
  input: { month: number; year: number; orderedIds: number[] },
) {
  const periodRows = await db
    .select({ id: caixinhas.id })
    .from(caixinhas)
    .where(
      and(
        eq(caixinhas.userId, userId),
        eq(caixinhas.month, input.month),
        eq(caixinhas.year, input.year),
      ),
    )

  const periodIds = new Set(periodRows.map((row) => row.id))
  const orderedSet = new Set(input.orderedIds)

  if (
    orderedSet.size !== input.orderedIds.length ||
    orderedSet.size !== periodIds.size ||
    !input.orderedIds.every((id) => periodIds.has(id))
  ) {
    throw new Error('Ordem inválida para o período')
  }

  await Promise.all(
    input.orderedIds.map((id, index) =>
      db
        .update(caixinhas)
        .set({ sortOrder: index })
        .where(and(eq(caixinhas.id, id), eq(caixinhas.userId, userId))),
    ),
  )
}

export async function clonePeriodoCaixinhas(
  db: Database,
  userId: number,
  input: {
    sourceMonth: number
    sourceYear: number
    targetMonth: number
    targetYear: number
    caixinhaIds?: number[]
  },
) {
  const sourceRows = await db
    .select()
    .from(caixinhas)
    .where(
      and(
        eq(caixinhas.userId, userId),
        eq(caixinhas.month, input.sourceMonth),
        eq(caixinhas.year, input.sourceYear),
      ),
    )
    .orderBy(asc(caixinhas.sortOrder), asc(caixinhas.name))

  if (sourceRows.length === 0) {
    throw new Error('Nenhuma caixinha no período de origem')
  }

  const selectedIds = input.caixinhaIds ? new Set(input.caixinhaIds) : null
  const selectedRows = selectedIds
    ? sourceRows.filter((row) => selectedIds.has(row.id))
    : sourceRows

  if (selectedRows.length === 0) {
    throw new Error('Nenhuma caixinha selecionada')
  }

  const targetRows = await db
    .select({ name: caixinhas.name, sortOrder: caixinhas.sortOrder })
    .from(caixinhas)
    .where(
      and(
        eq(caixinhas.userId, userId),
        eq(caixinhas.month, input.targetMonth),
        eq(caixinhas.year, input.targetYear),
      ),
    )

  const targetNames = new Set(
    targetRows.map((row) => caixinhaNameKey(row.name)),
  )
  const lastOrder = targetRows.reduce(
    (max, row) => Math.max(max, row.sortOrder),
    -1,
  )
  const toClone = selectedRows.filter(
    (row) => !targetNames.has(caixinhaNameKey(row.name)),
  )

  if (toClone.length > 0) {
    await db.insert(caixinhas).values(
      toClone.map((row, index) => ({
        userId,
        name: row.name,
        targetAmountCents: row.targetAmountCents,
        month: input.targetMonth,
        year: input.targetYear,
        sortOrder: lastOrder + 1 + index,
        observacao: row.observacao,
        paymentDay: clampPaymentDay(
          row.paymentDay,
          input.targetMonth,
          input.targetYear,
        ),
      })),
    )
  }

  return {
    created: toClone.length,
    skipped: selectedRows.length - toClone.length,
  }
}

export async function repeatPeriodoCaixinhas(
  db: Database,
  userId: number,
  input: {
    sourceMonth: number
    sourceYear: number
    months: number
  },
) {
  if (
    !Number.isInteger(input.months) ||
    input.months < 1 ||
    input.months > 24
  ) {
    throw new Error(
      `Quantidade de meses inválida: ${input.months} (esperado 1 a 24)`,
    )
  }

  const months: Array<{
    month: number
    year: number
    created: number
    skipped: number
  }> = []
  let created = 0
  let skipped = 0

  for (let offset = 1; offset <= input.months; offset += 1) {
    const target = shiftPeriod(input.sourceMonth, input.sourceYear, offset)

    if (target.year > 2100) {
      throw new Error('Período de destino inválido')
    }

    const result = await clonePeriodoCaixinhas(db, userId, {
      sourceMonth: input.sourceMonth,
      sourceYear: input.sourceYear,
      targetMonth: target.month,
      targetYear: target.year,
    })

    created += result.created
    skipped += result.skipped
    months.push({ ...target, ...result })
  }

  return { created, skipped, months }
}

export async function listCaixinhasWithProgress(
  db: Database,
  userId: number,
): Promise<CaixinhaProgress[]> {
  const rows = await db
    .select({
      id: caixinhas.id,
      name: caixinhas.name,
      month: caixinhas.month,
      year: caixinhas.year,
      targetAmountCents: caixinhas.targetAmountCents,
      observacao: caixinhas.observacao,
      paymentDay: caixinhas.paymentDay,
      savedCents: sql<number>`coalesce(sum(${depositos.amountCents}), 0)`,
    })
    .from(caixinhas)
    .leftJoin(depositos, eq(depositos.caixinhaId, caixinhas.id))
    .where(eq(caixinhas.userId, userId))
    .groupBy(caixinhas.id)
    .orderBy(
      asc(caixinhas.year),
      asc(caixinhas.month),
      asc(caixinhas.sortOrder),
      asc(caixinhas.name),
    )

  return rows.map((row) => {
    const progress = calculateProgress({
      targetAmountCents: row.targetAmountCents,
      deposits: [{ amountCents: row.savedCents }],
    })

    return {
      id: row.id,
      name: row.name,
      month: row.month,
      year: row.year,
      targetAmountCents: row.targetAmountCents,
      observacao: row.observacao ?? null,
      paymentDay: row.paymentDay ?? null,
      savedCents: progress.savedCents,
      remainingCents: progress.remainingCents,
      percent: progress.percent,
      completed: progress.completed,
    }
  })
}

export async function listDepositosByCaixinha(
  db: Database,
  userId: number,
  caixinhaId: number,
) {
  await getCaixinhaForUser(db, userId, caixinhaId)

  return db
    .select()
    .from(depositos)
    .where(eq(depositos.caixinhaId, caixinhaId))
    .orderBy(asc(depositos.year), asc(depositos.month), asc(depositos.day))
}

export async function listHistoricoTransacoes(
  db: Database,
  userId: number,
  input: { month: number; year: number; page: number },
): Promise<HistoricoTransacoesPage> {
  const pageSize = HISTORICO_PAGE_SIZE
  const page = Math.max(1, input.page)
  const whereClause = and(
    eq(caixinhas.userId, userId),
    eq(depositos.month, input.month),
    eq(depositos.year, input.year),
  )

  const [{ count }] = await db
    .select({ count: sql<number>`count(*)` })
    .from(depositos)
    .innerJoin(caixinhas, eq(depositos.caixinhaId, caixinhas.id))
    .where(whereClause)

  const total = Number(count ?? 0)
  const totalPages = total === 0 ? 0 : Math.ceil(total / pageSize)
  const safePage = totalPages === 0 ? 1 : Math.min(page, totalPages)
  const offset = (safePage - 1) * pageSize

  const rows = await db
    .select({
      id: depositos.id,
      caixinhaId: depositos.caixinhaId,
      caixinhaName: caixinhas.name,
      caixinhaMonth: caixinhas.month,
      caixinhaYear: caixinhas.year,
      amountCents: depositos.amountCents,
      day: depositos.day,
      month: depositos.month,
      year: depositos.year,
    })
    .from(depositos)
    .innerJoin(caixinhas, eq(depositos.caixinhaId, caixinhas.id))
    .where(whereClause)
    .orderBy(
      desc(depositos.year),
      desc(depositos.month),
      desc(depositos.day),
      desc(depositos.id),
    )
    .limit(pageSize)
    .offset(offset)

  return {
    items: rows,
    total,
    page: safePage,
    pageSize,
    totalPages,
  }
}
