import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'

import { useMediaQuery } from '#/hooks/useMediaQuery'
import {
  formatCurrency,
  formatDepositDate,
  truncateObservacao,
} from '#/lib/caixinhas/domain'
import type { CaixinhaProgress } from '#/lib/caixinhas/types'
import type { CaixinhasViewMode } from '#/lib/view-mode'

type SortableCaixinhasGridProps = {
  caixinhas: CaixinhaProgress[]
  month: number
  year: number
  isReordering: boolean
  viewMode?: CaixinhasViewMode
  onReorder: (orderedIds: number[]) => Promise<void>
  onEdit: (caixinha: CaixinhaProgress) => void
  onView: (caixinha: CaixinhaProgress) => void
  onPay: (caixinha: CaixinhaProgress) => void
}

function paymentLabelFor(caixinha: CaixinhaProgress) {
  if (!caixinha.paymentDay) {
    return null
  }

  return `Pagamento: ${formatDepositDate(
    caixinha.paymentDay,
    caixinha.month,
    caixinha.year,
  ).slice(0, 5)}`
}

function CompletedBadge() {
  return (
    <span className="rounded-full bg-emerald-100 px-2 py-1 text-xs font-semibold text-emerald-800">
      Concluída
    </span>
  )
}

function CaixinhaActions({
  caixinha,
  onEdit,
  onView,
  onPay,
}: {
  caixinha: CaixinhaProgress
  onEdit: (caixinha: CaixinhaProgress) => void
  onView: (caixinha: CaixinhaProgress) => void
  onPay: (caixinha: CaixinhaProgress) => void
}) {
  return (
    <>
      <button
        type="button"
        onClick={() => onView(caixinha)}
        aria-label={`Ver ${caixinha.name}`}
        className="inline-flex min-h-10 items-center rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-100"
      >
        Ver
      </button>
      <button
        type="button"
        onClick={() => onPay(caixinha)}
        disabled={caixinha.completed}
        className="inline-flex min-h-10 items-center rounded-lg bg-emerald-600 px-3 text-sm font-medium text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
      >
        Pagar
      </button>
      <button
        type="button"
        onClick={() => onEdit(caixinha)}
        className="inline-flex min-h-10 items-center rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-100"
      >
        Editar
      </button>
    </>
  )
}

function CaixinhaCard({
  caixinha,
  onEdit,
  onView,
  onPay,
  dragHandle,
  viewMode = 'grid',
}: {
  caixinha: CaixinhaProgress
  onEdit: (caixinha: CaixinhaProgress) => void
  onView: (caixinha: CaixinhaProgress) => void
  onPay: (caixinha: CaixinhaProgress) => void
  dragHandle?: ReactNode
  viewMode?: CaixinhasViewMode
}) {
  const observacaoPreview = truncateObservacao(caixinha.observacao)
  const paymentLabel = paymentLabelFor(caixinha)

  if (viewMode === 'list') {
    return (
      <article
        data-layout="list"
        className="flex flex-col gap-3 rounded-xl border border-slate-100 bg-slate-50 p-3 sm:flex-row sm:items-center"
      >
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {dragHandle}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="font-semibold text-slate-900">{caixinha.name}</h4>
              {caixinha.completed ? <CompletedBadge /> : null}
              {paymentLabel ? (
                <span className="text-xs text-slate-500">{paymentLabel}</span>
              ) : null}
            </div>
            <p className="mt-0.5 text-sm text-slate-700">
              {formatCurrency(caixinha.savedCents)} /{' '}
              {formatCurrency(caixinha.targetAmountCents)} · {caixinha.percent}%
            </p>
            <p className="text-xs text-slate-500">
              Faltam {formatCurrency(caixinha.remainingCents)}
            </p>
            {observacaoPreview ? (
              <p
                data-testid="caixinha-observacao-preview"
                className="mt-1 text-xs text-slate-600"
              >
                {observacaoPreview}
              </p>
            ) : null}
          </div>
        </div>

        <div className="h-2.5 w-full shrink-0 overflow-hidden rounded-full bg-slate-200 sm:w-28">
          <div
            className="h-full rounded-full bg-emerald-500 transition-all"
            style={{ width: `${caixinha.percent}%` }}
          />
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <CaixinhaActions
            caixinha={caixinha}
            onEdit={onEdit}
            onView={onView}
            onPay={onPay}
          />
        </div>
      </article>
    )
  }

  return (
    <article
      data-layout="grid"
      className="rounded-xl border border-slate-100 bg-slate-50 p-4"
    >
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2">
          {dragHandle}
          <div className="min-w-0">
            <h4 className="font-semibold text-slate-900">{caixinha.name}</h4>
            <p className="text-sm text-slate-600">
              Meta: {formatCurrency(caixinha.targetAmountCents)}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {caixinha.completed ? <CompletedBadge /> : null}
          <CaixinhaActions
            caixinha={caixinha}
            onEdit={onEdit}
            onView={onView}
            onPay={onPay}
          />
        </div>
      </div>

      <div className="mb-2 h-2.5 overflow-hidden rounded-full bg-slate-200">
        <div
          className="h-full rounded-full bg-emerald-500 transition-all"
          style={{ width: `${caixinha.percent}%` }}
        />
      </div>

      <div className="flex items-center justify-between text-sm text-slate-700">
        <span>
          {formatCurrency(caixinha.savedCents)} /{' '}
          {formatCurrency(caixinha.targetAmountCents)}
        </span>
        <span>{caixinha.percent}%</span>
      </div>
      <p className="mt-1 text-xs text-slate-500">
        Faltam {formatCurrency(caixinha.remainingCents)}
      </p>
      {paymentLabel ? (
        <p className="mt-1 text-xs text-slate-500">{paymentLabel}</p>
      ) : null}
      {observacaoPreview ? (
        <p
          data-testid="caixinha-observacao-preview"
          className="mt-2 text-xs text-slate-600"
        >
          {observacaoPreview}
        </p>
      ) : null}
    </article>
  )
}

function SortableCaixinhaCard({
  caixinha,
  onEdit,
  onView,
  onPay,
  isReordering,
  viewMode,
}: {
  caixinha: CaixinhaProgress
  onEdit: (caixinha: CaixinhaProgress) => void
  onView: (caixinha: CaixinhaProgress) => void
  onPay: (caixinha: CaixinhaProgress) => void
  isReordering: boolean
  viewMode: CaixinhasViewMode
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: caixinha.id })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  const dragHandle = (
    <button
      type="button"
      className="mt-0.5 inline-flex min-h-10 min-w-10 shrink-0 cursor-grab items-center justify-center rounded-lg text-slate-400 hover:bg-white hover:text-slate-600 active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-50"
      aria-label={`Reordenar ${caixinha.name}`}
      disabled={isReordering}
      {...attributes}
      {...listeners}
    >
      <GripVertical className="h-4 w-4" />
    </button>
  )

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={isDragging ? 'z-10 opacity-80' : undefined}
    >
      <CaixinhaCard
        caixinha={caixinha}
        onEdit={onEdit}
        onView={onView}
        onPay={onPay}
        dragHandle={dragHandle}
        viewMode={viewMode}
      />
    </div>
  )
}

export function SortableCaixinhasGrid({
  caixinhas,
  month,
  year,
  isReordering,
  viewMode = 'grid',
  onReorder,
  onEdit,
  onView,
  onPay,
}: SortableCaixinhasGridProps) {
  const isDesktop = useMediaQuery('(min-width: 768px)')
  const [items, setItems] = useState(caixinhas)
  const isList = viewMode === 'list'

  useEffect(() => {
    setItems(caixinhas)
  }, [caixinhas])

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 8 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  )

  async function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event

    if (!over || active.id === over.id) {
      return
    }

    const oldIndex = items.findIndex((item) => item.id === active.id)
    const newIndex = items.findIndex((item) => item.id === over.id)
    const nextItems = arrayMove(items, oldIndex, newIndex)

    setItems(nextItems)

    try {
      await onReorder(nextItems.map((item) => item.id))
    } catch {
      setItems(caixinhas)
    }
  }

  const containerClassName = isList ? 'grid gap-2' : 'grid gap-4 md:grid-cols-2'
  const sortingStrategy = isList
    ? verticalListSortingStrategy
    : rectSortingStrategy

  if (!isDesktop) {
    return (
      <div
        className={containerClassName}
        data-period={`${month}/${year}`}
        data-view-mode={viewMode}
      >
        {items.map((caixinha) => (
          <CaixinhaCard
            key={caixinha.id}
            caixinha={caixinha}
            onEdit={onEdit}
            onView={onView}
            onPay={onPay}
            viewMode={viewMode}
          />
        ))}
      </div>
    )
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
    >
      <SortableContext
        items={items.map((item) => item.id)}
        strategy={sortingStrategy}
      >
        <div
          className={containerClassName}
          data-period={`${month}/${year}`}
          data-view-mode={viewMode}
        >
          {items.map((caixinha) => (
            <SortableCaixinhaCard
              key={caixinha.id}
              caixinha={caixinha}
              onEdit={onEdit}
              onView={onView}
              onPay={onPay}
              isReordering={isReordering}
              viewMode={viewMode}
            />
          ))}
        </div>
      </SortableContext>
    </DndContext>
  )
}
