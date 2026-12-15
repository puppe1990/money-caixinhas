export type CaixinhasViewMode = 'grid' | 'list'

export const CAIXINHAS_VIEW_MODE_KEY = 'caixinhas_view_mode'

export function parseCaixinhasViewMode(
  value: string | null | undefined,
): CaixinhasViewMode {
  return value === 'list' ? 'list' : 'grid'
}

type StorageReader = { getItem: (key: string) => string | null }
type StorageWriter = { setItem: (key: string, value: string) => void }

export function readCaixinhasViewMode(
  storage: StorageReader | null | undefined,
): CaixinhasViewMode {
  if (!storage) {
    return 'grid'
  }

  try {
    return parseCaixinhasViewMode(storage.getItem(CAIXINHAS_VIEW_MODE_KEY))
  } catch {
    return 'grid'
  }
}

export function saveCaixinhasViewMode(
  storage: StorageWriter | null | undefined,
  mode: CaixinhasViewMode,
) {
  if (!storage) {
    return
  }

  try {
    storage.setItem(CAIXINHAS_VIEW_MODE_KEY, mode)
  } catch {
    //
  }
}
