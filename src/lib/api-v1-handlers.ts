import type { LibSQLDatabase } from 'drizzle-orm/libsql'

import type * as schema from '#/db/schema'
import {
  addDeposito,
  clonePeriodoCaixinhas,
  createCaixinha,
  deleteCaixinha,
  deleteDeposito,
  getCaixinhaForUser,
  getDepositoForUser,
  listCaixinhasWithProgress,
  listDepositosByCaixinha,
  listHistoricoTransacoes,
  reorderCaixinhas,
  repeatPeriodoCaixinhas,
  updateCaixinha,
  updateDeposito,
} from '#/lib/caixinhas/repository'
import {
  calculateProgress,
  groupCaixinhasByPeriod,
  summarizePeriod,
} from '#/lib/caixinhas/domain'
import type { CaixinhaProgress } from '#/lib/caixinhas/types'

import type { ApiTokenUser } from './api-tokens'
import {
  ApiError,
  jsonOk,
  parseApiInput,
  parsePositiveId,
  queryParams,
} from './api-v1-http'
import {
  addDepositoApiSchema,
  cloneApiSchema,
  createCaixinhaApiSchema,
  fullDepositoApiSchema,
  historicoQuerySchema,
  periodQuerySchema,
  reorderApiSchema,
  repeatApiSchema,
  updateCaixinhaApiSchema,
  updateDepositoApiSchema,
} from './api-v1-schemas'

type Database = LibSQLDatabase<typeof schema>

export type ApiWorkspace = {
  db: Database
  user: ApiTokenUser
}

type PeriodQuery = {
  month?: number
  year?: number
}

function caixinhaWithProgress(row: {
  id: number
  name: string
  month: number
  year: number
  targetAmountCents: number
  observacao?: string | null
  paymentDay?: number | null
  savedCents?: number
}): CaixinhaProgress {
  const progress = calculateProgress({
    targetAmountCents: row.targetAmountCents,
    deposits: [{ amountCents: row.savedCents ?? 0 }],
  })

  return {
    id: row.id,
    name: row.name,
    month: row.month,
    year: row.year,
    targetAmountCents: row.targetAmountCents,
    savedCents: progress.savedCents,
    remainingCents: progress.remainingCents,
    percent: progress.percent,
    completed: progress.completed,
    observacao: row.observacao ?? null,
    paymentDay: row.paymentDay ?? null,
  }
}

function filterByPeriod(
  caixinhas: CaixinhaProgress[],
  query: PeriodQuery,
): CaixinhaProgress[] {
  return caixinhas.filter(
    (item) =>
      (query.month === undefined || item.month === query.month) &&
      (query.year === undefined || item.year === query.year),
  )
}

async function loadCaixinhas(ws: ApiWorkspace, query: PeriodQuery) {
  const all = await listCaixinhasWithProgress(ws.db, ws.user.id)
  const caixinhas = filterByPeriod(all, query)
  const periods = groupCaixinhasByPeriod(caixinhas).map((group) => ({
    key: group.key,
    label: group.label,
    month: group.month,
    year: group.year,
    totalSavedCents: group.totalSavedCents,
    totalTargetCents: group.totalTargetCents,
    totalPercent: group.totalPercent,
    totalRemainingCents: group.totalRemainingCents,
  }))

  return { caixinhas, summary: summarizePeriod(caixinhas), periods }
}

export async function handleMe(ws: ApiWorkspace): Promise<Response> {
  return jsonOk({ user: ws.user })
}

export async function handleListCaixinhas(
  ws: ApiWorkspace,
  url: URL,
): Promise<Response> {
  const query = parseApiInput(periodQuerySchema, queryParams(url))
  return jsonOk(await loadCaixinhas(ws, query))
}

export async function handleResumo(
  ws: ApiWorkspace,
  url: URL,
): Promise<Response> {
  const query = parseApiInput(periodQuerySchema, queryParams(url))
  const { summary, periods } = await loadCaixinhas(ws, query)
  return jsonOk({ summary, periods })
}

export async function handleGetCaixinha(
  ws: ApiWorkspace,
  rawId: string,
): Promise<Response> {
  const id = parsePositiveId(rawId)
  const all = await listCaixinhasWithProgress(ws.db, ws.user.id)
  const caixinha = all.find((item) => item.id === id)

  if (!caixinha) {
    throw new ApiError(404, 'NOT_FOUND', 'Caixinha não encontrada')
  }

  const depositos = await listDepositosByCaixinha(ws.db, ws.user.id, id)
  return jsonOk({ caixinha, depositos })
}

export async function handleListDepositos(
  ws: ApiWorkspace,
  rawId: string,
): Promise<Response> {
  const id = parsePositiveId(rawId)
  const depositos = await listDepositosByCaixinha(ws.db, ws.user.id, id)
  return jsonOk({ depositos })
}

export async function handleCreateCaixinha(
  ws: ApiWorkspace,
  body: Record<string, unknown>,
): Promise<Response> {
  const data = parseApiInput(createCaixinhaApiSchema, body)
  const created = await createCaixinha(ws.db, ws.user.id, {
    name: data.name,
    targetAmountCents: data.targetAmountCents,
    month: data.month,
    year: data.year,
    observacao: data.observacao ?? null,
    paymentDay: data.paymentDay ?? null,
  })

  return jsonOk({ caixinha: caixinhaWithProgress(created) })
}

export async function handleUpdateCaixinha(
  ws: ApiWorkspace,
  rawId: string,
  body: Record<string, unknown>,
): Promise<Response> {
  const id = parsePositiveId(rawId)
  const data = parseApiInput(updateCaixinhaApiSchema, body)

  if (Object.keys(data).length === 0) {
    throw new ApiError(
      400,
      'VALIDATION',
      'Informe ao menos um campo para atualizar',
    )
  }

  const existing = await getCaixinhaForUser(ws.db, ws.user.id, id)
  const merged = parseApiInput(createCaixinhaApiSchema, {
    name: data.name ?? existing.name,
    targetAmountCents: data.targetAmountCents ?? existing.targetAmountCents,
    month: data.month ?? existing.month,
    year: data.year ?? existing.year,
    observacao:
      data.observacao === undefined ? existing.observacao : data.observacao,
    paymentDay:
      data.paymentDay === undefined ? existing.paymentDay : data.paymentDay,
  })
  const updated = await updateCaixinha(ws.db, ws.user.id, id, merged)
  const all = await listCaixinhasWithProgress(ws.db, ws.user.id)
  const caixinha =
    all.find((item) => item.id === updated.id) ?? caixinhaWithProgress(updated)

  return jsonOk({ caixinha })
}

export async function handleDeleteCaixinha(
  ws: ApiWorkspace,
  rawId: string,
): Promise<Response> {
  const id = parsePositiveId(rawId)
  await deleteCaixinha(ws.db, ws.user.id, id)
  return jsonOk({ deleted: { id } })
}

export async function handleAddDeposito(
  ws: ApiWorkspace,
  rawId: string,
  body: Record<string, unknown>,
): Promise<Response> {
  const caixinhaId = parsePositiveId(rawId)
  const data = parseApiInput(addDepositoApiSchema, body)
  const deposito = await addDeposito(ws.db, ws.user.id, {
    caixinhaId,
    ...data,
  })

  return jsonOk({ deposito })
}

export async function handleUpdateDeposito(
  ws: ApiWorkspace,
  rawId: string,
  body: Record<string, unknown>,
): Promise<Response> {
  const id = parsePositiveId(rawId)
  const data = parseApiInput(updateDepositoApiSchema, body)

  if (Object.keys(data).length === 0) {
    throw new ApiError(
      400,
      'VALIDATION',
      'Informe ao menos um campo para atualizar',
    )
  }

  const existing = await getDepositoForUser(ws.db, ws.user.id, id)
  const merged = parseApiInput(fullDepositoApiSchema, {
    caixinhaId: data.caixinhaId ?? existing.caixinhaId,
    amountCents: data.amountCents ?? existing.amountCents,
    day: data.day ?? existing.day,
    month: data.month ?? existing.month,
    year: data.year ?? existing.year,
  })
  const deposito = await updateDeposito(ws.db, ws.user.id, id, merged)
  return jsonOk({ deposito })
}

export async function handleDeleteDeposito(
  ws: ApiWorkspace,
  rawId: string,
): Promise<Response> {
  const id = parsePositiveId(rawId)
  await deleteDeposito(ws.db, ws.user.id, id)
  return jsonOk({ deleted: { id } })
}

export async function handleClone(
  ws: ApiWorkspace,
  body: Record<string, unknown>,
): Promise<Response> {
  const data = parseApiInput(cloneApiSchema, body)
  const result = await clonePeriodoCaixinhas(ws.db, ws.user.id, data)
  return jsonOk(result)
}

export async function handleRepeat(
  ws: ApiWorkspace,
  body: Record<string, unknown>,
): Promise<Response> {
  const data = parseApiInput(repeatApiSchema, body)
  const result = await repeatPeriodoCaixinhas(ws.db, ws.user.id, data)
  return jsonOk(result)
}

export async function handleReorder(
  ws: ApiWorkspace,
  body: Record<string, unknown>,
): Promise<Response> {
  const data = parseApiInput(reorderApiSchema, body)
  await reorderCaixinhas(ws.db, ws.user.id, data)
  const all = await listCaixinhasWithProgress(ws.db, ws.user.id)
  return jsonOk({ caixinhas: filterByPeriod(all, data) })
}

export async function handleHistorico(
  ws: ApiWorkspace,
  url: URL,
): Promise<Response> {
  const query = parseApiInput(historicoQuerySchema, queryParams(url))
  const page = await listHistoricoTransacoes(ws.db, ws.user.id, query)
  return jsonOk(page)
}
