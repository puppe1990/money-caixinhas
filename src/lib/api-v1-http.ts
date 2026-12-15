import type { ZodType } from 'zod'

import { formatZodIssues } from '#/lib/server/parse-input'

export type ApiErrorCode =
  | 'UNAUTHENTICATED'
  | 'NOT_FOUND'
  | 'VALIDATION'
  | 'INTERNAL'

export class ApiError extends Error {
  status: number
  code: ApiErrorCode

  constructor(status: number, code: ApiErrorCode, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

const NOT_FOUND_MESSAGES = new Set([
  'Caixinha não encontrada',
  'Transação não encontrada',
  'Token não encontrado',
])

const VALIDATION_MESSAGES = new Set([
  'Valor inválido',
  'Data inválida',
  'Nenhuma caixinha no período de origem',
  'Ordem inválida para o período',
  'Período de destino inválido',
  'Nenhuma caixinha selecionada',
])

const VALIDATION_PREFIXES = ['Data de pagamento inválida']

export function jsonOk(data: unknown, status = 200): Response {
  return Response.json({ ok: true, data }, { status })
}

export function jsonFail(
  error: { code: string; message: string },
  status: number,
): Response {
  return Response.json({ ok: false, error }, { status })
}

export function readBearer(request: Request): string | null {
  const header = request.headers.get('authorization')
  if (!header) return null
  const match = /^Bearer\s+(\S+)/i.exec(header)
  return match?.[1] ?? null
}

export function apiSegments(pathname: string): string[] {
  const normalized =
    pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  const parts = normalized.split('/').filter(Boolean)
  if (parts[0] !== 'api' || parts[1] !== 'v1') return []
  return parts.slice(2)
}

export function parsePositiveId(raw: string): number {
  if (!/^[1-9]\d*$/.test(raw)) {
    throw new ApiError(
      400,
      'VALIDATION',
      `id inválido: ${raw} (esperado inteiro positivo)`,
    )
  }

  return Number(raw)
}

export async function readJsonBody(
  request: Request,
): Promise<Record<string, unknown>> {
  const text = await request.text()
  if (!text.trim()) return {}

  try {
    const parsed = JSON.parse(text) as unknown
    if (parsed == null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new ApiError(400, 'VALIDATION', 'JSON inválido')
    }
    return parsed as Record<string, unknown>
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw new ApiError(400, 'VALIDATION', 'JSON inválido')
  }
}

export function parseApiInput<T>(schema: ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data)
  if (!result.success) {
    throw new ApiError(400, 'VALIDATION', formatZodIssues(result.error.issues))
  }

  return result.data
}

export function queryParams(url: URL): Record<string, string> {
  const params: Record<string, string> = {}
  for (const [key, value] of url.searchParams.entries()) {
    if (value !== '') params[key] = value
  }
  return params
}

export function methodNotSupported(url: URL, method: string): Response {
  return jsonFail(
    {
      code: 'VALIDATION',
      message: `método ${method} não suportado em ${url.pathname}`,
    },
    400,
  )
}

export function errorResponse(error: unknown): Response {
  if (error instanceof ApiError) {
    return jsonFail({ code: error.code, message: error.message }, error.status)
  }

  const message = error instanceof Error ? error.message : String(error)
  if (NOT_FOUND_MESSAGES.has(message)) {
    return jsonFail({ code: 'NOT_FOUND', message }, 404)
  }
  if (
    VALIDATION_MESSAGES.has(message) ||
    VALIDATION_PREFIXES.some((prefix) => message.startsWith(prefix))
  ) {
    return jsonFail({ code: 'VALIDATION', message }, 400)
  }

  if (error instanceof Error) {
    console.error('[api-v1]', error)
  }

  return jsonFail({ code: 'INTERNAL', message: 'erro interno' }, 500)
}
