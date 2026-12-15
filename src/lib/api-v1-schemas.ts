import { z } from 'zod'

const monthField = z
  .number()
  .int()
  .min(1, 'Mês inválido')
  .max(12, 'Mês inválido')
const yearField = z
  .number()
  .int()
  .min(2000, 'Ano inválido')
  .max(2100, 'Ano inválido')

const observacaoSchema = z
  .string()
  .max(500, 'Observação deve ter no máximo 500 caracteres')
  .optional()
  .nullable()

export const createCaixinhaApiSchema = z.object({
  name: z.string().trim().min(1, 'Nome obrigatório'),
  targetAmountCents: z.number().int().min(0, 'Meta inválida'),
  month: monthField,
  year: yearField,
  observacao: observacaoSchema,
  paymentDay: z.number().int().min(1).max(31).nullable().optional(),
})

export const updateCaixinhaApiSchema = createCaixinhaApiSchema.partial()

export const addDepositoApiSchema = z.object({
  amountCents: z.number().int().min(0, 'Valor inválido'),
  day: z.number().int().min(1, 'Dia inválido').max(31, 'Dia inválido'),
  month: monthField,
  year: yearField,
})

export const fullDepositoApiSchema = addDepositoApiSchema.extend({
  caixinhaId: z.number().int().positive('Caixinha inválida'),
})

export const updateDepositoApiSchema = addDepositoApiSchema.partial().extend({
  caixinhaId: z.number().int().positive('Caixinha inválida').optional(),
})

export const cloneApiSchema = z.object({
  sourceMonth: monthField,
  sourceYear: yearField,
  targetMonth: monthField,
  targetYear: yearField,
  caixinhaIds: z.array(z.number().int().positive()).min(1).optional(),
})

export const repeatApiSchema = z.object({
  sourceMonth: monthField,
  sourceYear: yearField,
  months: z.number().int().min(1).max(24),
})

export const reorderApiSchema = z.object({
  month: monthField,
  year: yearField,
  orderedIds: z.array(z.number().int().positive()).min(1, 'Ordem inválida'),
})

export const periodQuerySchema = z.object({
  month: z.coerce.number().int().min(1).max(12).optional(),
  year: z.coerce.number().int().min(2000).max(2100).optional(),
})

export const historicoQuerySchema = z.object({
  month: z.coerce.number().int().min(1).max(12),
  year: z.coerce.number().int().min(2000).max(2100),
  page: z.coerce.number().int().min(1).default(1),
})
