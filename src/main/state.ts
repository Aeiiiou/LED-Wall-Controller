import type {
  AppState,
  ContentItem,
  DisplayInfo,
  ItemReport,
  OutputMode,
  Settings,
  Slot,
  Target
} from '../shared/types'

/** Pure state transitions. Nothing here touches Electron, so every rule is unit-testable. */

export const initialState: AppState = {
  displays: [],
  wallId: null,
  mode: 'off',
  preview: null,
  live: null,
  notice: null
}

const defaultSettings: Settings = { paused: false, loop: false, volume: 1, fit: 'contain', page: 1, zoom: 1 }

/** Whether the output window is covering the wall. */
export const isOnWall = (mode: OutputMode): boolean => mode === 'live' || mode === 'black'

const isExternal = (state: AppState, id: number | null): boolean =>
  state.displays.some((d) => d.id === id && !d.isPrimary)

function requireWall(state: AppState): void {
  if (!isExternal(state, state.wallId)) throw new Error('Choose the LED wall display first.')
}

// Displays

export function applyDisplays(state: AppState, displays: DisplayInfo[]): AppState {
  const next = { ...state, displays }
  if (isExternal(next, state.wallId)) return next

  // The wall is gone (or became the primary display). Never fall over to another
  // screen while live. Keep the content loaded so one click brings it back.
  const external = displays.filter((d) => !d.isPrimary)
  const wallId = external.length === 1 ? external[0]!.id : null
  if (!isOnWall(state.mode)) return { ...next, wallId }
  return state.live
    ? {
        ...next,
        wallId,
        mode: 'hidden',
        notice: 'The LED wall was disconnected. Reconnect it, then click Restore to bring the content back.'
      }
    : { ...next, wallId, mode: 'off', notice: 'The LED wall was disconnected.' }
}

export function selectWall(state: AppState, id: number): AppState {
  if (isOnWall(state.mode)) throw new Error('Hide or stop the output before changing the LED wall.')
  if (!isExternal(state, id)) throw new Error('That display cannot be used as the LED wall.')
  return { ...state, wallId: id, notice: null }
}

// Preparing. None of these may touch `live` or `mode`.

export function prepare(state: AppState, item: ContentItem): AppState {
  const preview: Slot = { item, settings: defaultSettings, pageCount: null, error: null }
  return { ...state, preview, notice: null }
}

export function clearPreview(state: AppState): AppState {
  return state.preview ? { ...state, preview: null } : state
}

// Output

export function show(state: AppState): AppState {
  requireWall(state)
  if (!state.preview) throw new Error('Prepare something in PREVIEW first.')
  if (state.preview.error) throw new Error('The item in PREVIEW could not be loaded.')
  return { ...state, live: state.preview, preview: null, mode: 'live', notice: null }
}

export function hide(state: AppState): AppState {
  if (!isOnWall(state.mode)) return state
  return { ...state, mode: state.live ? 'hidden' : 'off', notice: null }
}

/** Also works with nothing live, to cover the desktop before a show starts. */
export function black(state: AppState): AppState {
  if (state.mode === 'black') return state
  requireWall(state)
  return { ...state, mode: 'black', notice: null }
}

export function restore(state: AppState): AppState {
  if (state.mode !== 'black' && state.mode !== 'hidden') return state
  if (!state.live) return { ...state, mode: 'off', notice: null }
  requireWall(state)
  return { ...state, mode: 'live', notice: null }
}

export function stop(state: AppState): AppState {
  if (state.mode === 'off' && !state.live) return state
  return { ...state, live: null, mode: 'off', notice: null }
}

export function outputLost(state: AppState): AppState {
  return {
    ...state,
    live: null,
    mode: 'off',
    notice: 'The output stopped unexpectedly. Prepare the content again to continue.'
  }
}

// Changing and reporting on loaded items

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value))

export function setSettings(state: AppState, target: Target, patch: Partial<Settings>): AppState {
  const slot = state[target]
  if (!slot) return state
  const merged = { ...slot.settings, ...patch }
  const settings: Settings = {
    ...merged,
    volume: clamp(merged.volume, 0, 1),
    zoom: clamp(merged.zoom, 0.25, 4),
    page: clamp(Math.round(merged.page), 1, slot.pageCount ?? 1)
  }
  return { ...state, [target]: { ...slot, settings } }
}

/** Updates whichever slot holds the item. Late reports about replaced items change nothing. */
function updateItem(state: AppState, itemId: string, change: (slot: Slot) => Slot): AppState {
  for (const target of ['preview', 'live'] as const) {
    const slot = state[target]
    if (slot?.item.id === itemId) return { ...state, [target]: change(slot) }
  }
  return state
}

export function applyReport(state: AppState, report: ItemReport): AppState {
  return updateItem(state, report.itemId, (slot) => ({
    ...slot,
    pageCount: report.pageCount ?? slot.pageCount,
    error: report.error ?? slot.error,
    settings: report.ended ? { ...slot.settings, paused: true } : slot.settings
  }))
}

export function clearError(state: AppState, itemId: string): AppState {
  return updateItem(state, itemId, (slot) => ({ ...slot, error: null }))
}

export function setTitle(state: AppState, itemId: string, title: string): AppState {
  return updateItem(state, itemId, (slot) => ({ ...slot, item: { ...slot.item, title } }))
}
