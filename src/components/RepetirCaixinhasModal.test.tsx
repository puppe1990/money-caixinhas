/**
 * @vitest-environment jsdom
 */

import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { CaixinhaProgress } from '#/lib/caixinhas/types'

import { RepetirCaixinhasModal } from './RepetirCaixinhasModal'

function buildCaixinha(
  input: Partial<CaixinhaProgress> & {
    id: number
    name: string
    month: number
    year: number
  },
): CaixinhaProgress {
  return {
    targetAmountCents: 10000,
    savedCents: 0,
    remainingCents: 10000,
    percent: 0,
    completed: false,
    observacao: null,
    paymentDay: null,
    ...input,
  }
}

const caixinhasDeJunho: CaixinhaProgress[] = [
  buildCaixinha({ id: 1, name: 'Viagem', month: 6, year: 2026 }),
  buildCaixinha({ id: 2, name: 'Reserva', month: 6, year: 2026 }),
]

afterEach(() => {
  cleanup()
})

describe('RepetirCaixinhasModal', () => {
  it('mostra a prévia dos próximos meses e envia a quantidade', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn().mockResolvedValue(undefined)

    render(
      <RepetirCaixinhasModal
        open
        isSaving={false}
        error={null}
        sourceMonth={6}
        sourceYear={2026}
        caixinhas={caixinhasDeJunho}
        onClose={vi.fn()}
        onSave={onSave}
      />,
    )

    expect(
      screen.getByText('Repetir 2 caixinhas por 3 meses'),
    ).toBeInTheDocument()
    expect(screen.getByText('Julho/2026: 2 novas')).toBeInTheDocument()
    expect(screen.getByText('Setembro/2026: 2 novas')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Repetir caixinhas' }))

    expect(onSave).toHaveBeenCalledWith({
      sourceMonth: 6,
      sourceYear: 2026,
      months: 3,
    })
  })

  it('recalcula a prévia ao mudar a quantidade de meses', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn().mockResolvedValue(undefined)

    render(
      <RepetirCaixinhasModal
        open
        isSaving={false}
        error={null}
        sourceMonth={6}
        sourceYear={2026}
        caixinhas={caixinhasDeJunho}
        onClose={vi.fn()}
        onSave={onSave}
      />,
    )

    const input = screen.getByLabelText('Quantidade de meses')
    await user.clear(input)
    await user.type(input, '2')

    expect(screen.queryByText('Setembro/2026: 2 novas')).not.toBeInTheDocument()
    expect(screen.getByText('Agosto/2026: 2 novas')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Repetir caixinhas' }))

    expect(onSave).toHaveBeenCalledWith({
      sourceMonth: 6,
      sourceYear: 2026,
      months: 2,
    })
  })

  it('avisa quando o mês de destino já tem a caixinha', () => {
    render(
      <RepetirCaixinhasModal
        open
        isSaving={false}
        error={null}
        sourceMonth={6}
        sourceYear={2026}
        caixinhas={[
          ...caixinhasDeJunho,
          buildCaixinha({ id: 3, name: 'viagem', month: 7, year: 2026 }),
        ]}
        onClose={vi.fn()}
        onSave={vi.fn().mockResolvedValue(undefined)}
      />,
    )

    expect(
      screen.getByText('Julho/2026: 1 nova · 1 já existente (ignorada)'),
    ).toBeInTheDocument()
    expect(
      screen.getByText('1 já existente será ignorada nos próximos meses.'),
    ).toBeInTheDocument()
  })
})
