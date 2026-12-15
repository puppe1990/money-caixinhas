import { useEffect, useState } from 'react'

import { ModalCloseButton, ModalShell } from '#/components/ModalShell'
import {
  buildClonePlan,
  periodLabel,
  shiftPeriod,
} from '#/lib/caixinhas/domain'
import type { CaixinhaProgress } from '#/lib/caixinhas/types'

const DEFAULT_MONTHS = 3
const MAX_MONTHS = 24

type RepetirCaixinhasModalProps = {
  open: boolean
  isSaving: boolean
  error: string | null
  sourceMonth: number
  sourceYear: number
  caixinhas: CaixinhaProgress[]
  onClose: () => void
  onSave: (data: {
    sourceMonth: number
    sourceYear: number
    months: number
  }) => Promise<void>
}

function clampMonths(value: number) {
  if (!Number.isFinite(value)) return 1
  return Math.min(MAX_MONTHS, Math.max(1, Math.trunc(value)))
}

function plural(count: number, singular: string, pluralForm: string) {
  return count === 1 ? singular : pluralForm
}

export function RepetirCaixinhasModal({
  open,
  isSaving,
  error,
  sourceMonth,
  sourceYear,
  caixinhas,
  onClose,
  onSave,
}: RepetirCaixinhasModalProps) {
  const [monthsInput, setMonthsInput] = useState(String(DEFAULT_MONTHS))

  useEffect(() => {
    if (open) {
      setMonthsInput(String(DEFAULT_MONTHS))
    }
  }, [open])

  if (!open) {
    return null
  }

  const months = clampMonths(Number(monthsInput))
  const source = caixinhas.filter(
    (caixinha) =>
      caixinha.month === sourceMonth && caixinha.year === sourceYear,
  )
  const targets = Array.from({ length: months }, (_, index) => {
    const target = shiftPeriod(sourceMonth, sourceYear, index + 1)
    const targetCaixinhas = caixinhas.filter(
      (caixinha) =>
        caixinha.month === target.month && caixinha.year === target.year,
    )
    return { ...target, ...buildClonePlan(source, targetCaixinhas) }
  })
  const totalToClone = targets.reduce(
    (total, target) => total + target.toClone.length,
    0,
  )
  const totalSkipped = targets.reduce(
    (total, target) => total + target.skipped.length,
    0,
  )

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    await onSave({ sourceMonth, sourceYear, months })
  }

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      labelledBy="repetir-caixinhas-title"
    >
      <div className="mb-5 flex items-start justify-between gap-3">
        <div>
          <h2
            id="repetir-caixinhas-title"
            className="text-lg font-semibold text-slate-900"
          >
            Repetir por meses
          </h2>
          <p className="text-sm text-slate-500">
            Copia as caixinhas de {periodLabel(sourceMonth, sourceYear)} para os
            próximos meses, sem os depósitos
          </p>
        </div>
        <ModalCloseButton onClose={onClose} />
      </div>

      {error ? (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      <form onSubmit={handleSubmit} className="space-y-4">
        <label className="block space-y-1 text-sm">
          <span className="font-medium text-slate-700">
            Quantidade de meses
          </span>
          <input
            className="w-full rounded-lg border border-slate-300 px-3 py-2"
            type="number"
            min={1}
            max={MAX_MONTHS}
            value={monthsInput}
            onChange={(event) => setMonthsInput(event.target.value)}
            onBlur={() => setMonthsInput(String(months))}
            required
          />
        </label>

        <div className="space-y-2 rounded-xl bg-slate-50 px-3 py-3 text-sm">
          {source.length === 0 ? (
            <p className="font-medium text-slate-700">
              Nada para repetir em {periodLabel(sourceMonth, sourceYear)}
            </p>
          ) : (
            <>
              <p className="font-medium text-slate-700">
                Repetir {source.length}{' '}
                {plural(source.length, 'caixinha', 'caixinhas')} por {months}{' '}
                {plural(months, 'mês', 'meses')}
              </p>
              <ul className="max-h-40 space-y-1 overflow-y-auto text-slate-600">
                {targets.map((target) => {
                  const skippedLabel =
                    target.skipped.length > 0
                      ? ` · ${target.skipped.length} já ${plural(
                          target.skipped.length,
                          'existente',
                          'existentes',
                        )} (${plural(
                          target.skipped.length,
                          'ignorada',
                          'ignoradas',
                        )})`
                      : ''
                  return (
                    <li key={`${target.year}-${target.month}`}>
                      {periodLabel(target.month, target.year)}:{' '}
                      {target.toClone.length}{' '}
                      {plural(target.toClone.length, 'nova', 'novas')}
                      {skippedLabel}
                    </li>
                  )
                })}
              </ul>
              {totalSkipped > 0 ? (
                <p className="text-amber-700">
                  {totalSkipped} já{' '}
                  {plural(totalSkipped, 'existente', 'existentes')}{' '}
                  {plural(totalSkipped, 'será', 'serão')}{' '}
                  {plural(totalSkipped, 'ignorada', 'ignoradas')} nos próximos
                  meses.
                </p>
              ) : null}
            </>
          )}
          <p className="text-slate-600">
            Metas, nomes e observações são copiados; os depósitos começam do
            zero.
          </p>
        </div>

        <div className="flex flex-col gap-3 pt-2 sm:flex-row">
          <button
            type="submit"
            disabled={isSaving || source.length === 0 || totalToClone === 0}
            className="flex-1 rounded-lg bg-emerald-600 px-4 py-2 font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            {isSaving ? 'Repetindo...' : 'Repetir caixinhas'}
          </button>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="rounded-lg border border-slate-300 px-4 py-2 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            Cancelar
          </button>
        </div>
      </form>
    </ModalShell>
  )
}
