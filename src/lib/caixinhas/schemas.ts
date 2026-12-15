import { z } from 'zod'

const observacaoSchema = z
  .string()
  .max(500, 'Observação deve ter no máximo 500 caracteres')
  .optional()
  .nullable()

export const createCaixinhaSchema = z.object({
  name: z.string().min(1, 'Nome obrigatório'),
  targetAmount: z.string().min(1, 'Meta obrigatória'),
  month: z.coerce.number().int().min(1).max(12),
  year: z.coerce.number().int().min(2000).max(2100),
  observacao: observacaoSchema,
  paymentDay: z
    .union([z.coerce.number().int().min(1).max(31), z.null()])
    .optional(),
})

export const addDepositoSchema = z.object({
  caixinhaId: z.coerce.number().int().positive(),
  amount: z.string().min(1, 'Valor obrigatório'),
  day: z.coerce.number().int().min(1).max(31),
  month: z.coerce.number().int().min(1).max(12),
  year: z.coerce.number().int().min(2000).max(2100),
})

export const updateCaixinhaSchema = createCaixinhaSchema.extend({
  id: z.coerce.number().int().positive(),
})

export const deleteCaixinhaSchema = z.object({
  id: z.coerce.number().int().positive(),
})

export const reorderCaixinhasSchema = z.object({
  month: z.coerce.number().int().min(1).max(12),
  year: z.coerce.number().int().min(2000).max(2100),
  orderedIds: z.array(z.coerce.number().int().positive()).min(1),
})

export const cloneCaixinhasSchema = z.object({
  sourceMonth: z.coerce.number().int().min(1).max(12),
  sourceYear: z.coerce.number().int().min(2000).max(2100),
  targetMonth: z.coerce.number().int().min(1).max(12),
  targetYear: z.coerce.number().int().min(2000).max(2100),
  caixinhaIds: z.array(z.coerce.number().int().positive()).min(1).optional(),
})

export const repeatCaixinhasSchema = z.object({
  sourceMonth: z.coerce.number().int().min(1).max(12),
  sourceYear: z.coerce.number().int().min(2000).max(2100),
  months: z.coerce.number().int().min(1).max(24),
})

export const historicoPeriodSchema = z.object({
  month: z.coerce.number().int().min(1).max(12),
  year: z.coerce.number().int().min(2000).max(2100),
  page: z.coerce.number().int().min(1).default(1),
})

export const deleteDepositoSchema = z.object({
  id: z.coerce.number().int().positive(),
})

export const updateDepositoSchema = addDepositoSchema.extend({
  id: z.coerce.number().int().positive(),
})
