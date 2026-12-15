import type { LibSQLDatabase } from 'drizzle-orm/libsql'

import type * as schema from '#/db/schema'
import { resolveApiToken } from '#/lib/api-tokens'
import {
  apiSegments,
  errorResponse,
  jsonFail,
  methodNotSupported,
  readBearer,
  readJsonBody,
} from '#/lib/api-v1-http'
import {
  handleAddDeposito,
  handleClone,
  handleCreateCaixinha,
  handleDeleteCaixinha,
  handleDeleteDeposito,
  handleGetCaixinha,
  handleHistorico,
  handleListCaixinhas,
  handleListDepositos,
  handleMe,
  handleReorder,
  handleRepeat,
  handleResumo,
  handleUpdateCaixinha,
  handleUpdateDeposito,
} from '#/lib/api-v1-handlers'
import type { ApiWorkspace } from '#/lib/api-v1-handlers'

type Database = LibSQLDatabase<typeof schema>

const BODY_METHODS = new Set(['POST', 'PATCH', 'PUT'])

async function dispatch(
  ws: ApiWorkspace,
  method: string,
  segments: string[],
  url: URL,
  body: Record<string, unknown>,
): Promise<Response> {
  const [head, second, third] = segments

  if (head === 'me' && !second) {
    if (method === 'GET') return handleMe(ws)
    return methodNotSupported(url, method)
  }

  if (head === 'resumo' && !second) {
    if (method === 'GET') return handleResumo(ws, url)
    return methodNotSupported(url, method)
  }

  if (head === 'caixinhas' && !second) {
    if (method === 'GET') return handleListCaixinhas(ws, url)
    if (method === 'POST') return handleCreateCaixinha(ws, body)
    return methodNotSupported(url, method)
  }

  if (head === 'caixinhas' && second === 'clone' && !third) {
    if (method === 'POST') return handleClone(ws, body)
    return methodNotSupported(url, method)
  }

  if (head === 'caixinhas' && second === 'reorder' && !third) {
    if (method === 'POST') return handleReorder(ws, body)
    return methodNotSupported(url, method)
  }

  if (head === 'caixinhas' && second === 'repeat' && !third) {
    if (method === 'POST') return handleRepeat(ws, body)
    return methodNotSupported(url, method)
  }

  if (head === 'caixinhas' && second && !third) {
    if (method === 'GET') return handleGetCaixinha(ws, second)
    if (method === 'PATCH') return handleUpdateCaixinha(ws, second, body)
    if (method === 'DELETE') return handleDeleteCaixinha(ws, second)
    return methodNotSupported(url, method)
  }

  if (head === 'caixinhas' && second && third === 'depositos' && !segments[3]) {
    if (method === 'GET') return handleListDepositos(ws, second)
    if (method === 'POST') return handleAddDeposito(ws, second, body)
    return methodNotSupported(url, method)
  }

  if (head === 'depositos' && second && !third) {
    if (method === 'PATCH') return handleUpdateDeposito(ws, second, body)
    if (method === 'DELETE') return handleDeleteDeposito(ws, second)
    return methodNotSupported(url, method)
  }

  if (head === 'historico' && !second) {
    if (method === 'GET') return handleHistorico(ws, url)
    return methodNotSupported(url, method)
  }

  return jsonFail({ code: 'NOT_FOUND', message: 'rota não encontrada' }, 404)
}

export async function handleApiV1(
  request: Request,
  db: Database,
): Promise<Response> {
  try {
    const user = await resolveApiToken(db, readBearer(request))
    if (!user) {
      return jsonFail(
        { code: 'UNAUTHENTICATED', message: 'Token inválido ou ausente' },
        401,
      )
    }

    const url = new URL(request.url)
    const method = request.method.toUpperCase()
    const segments = apiSegments(url.pathname)
    const body = BODY_METHODS.has(method) ? await readJsonBody(request) : {}

    return await dispatch({ db, user }, method, segments, url, body)
  } catch (error) {
    return errorResponse(error)
  }
}
