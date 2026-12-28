import type {
  AppState,
  ContentItem,
  DisplayInfo,
  ItemReport,
  OutputMode,
  Rect,
  SavedItem,
  Settings,
  SlidesInfo,
  Slot,
  Target,
  WindowInfo
} from '../shared/types'
import { hwndOf, isOpening } from '../shared/windows'

/** Pure state transitions. Nothing here touches Electron, so every rule is unit-testable. */

export const initialState: AppState = {
  displays: [],
  wallId: null,
  mode: 'off',
  preview: null,
  live: null,
  saved: [],
  windows: [],
  windowsError: null,
  notice: null
}

export const defaultSettings: Settings = { paused: false, loop: false, volume: 1, fit: 'contain', page: 1, zoom: 1, place: 'mirror', pageOnly: true }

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

const pageOf = (windows: WindowInfo[], item: ContentItem): Rect | null =>
  item.kind === 'window' ? (windows.find((w) => w.hwnd === hwndOf(item.url))?.page ?? null) : null

const newSlot = (state: AppState, item: ContentItem, settings: Settings, savedId: string | null = null): Slot => ({
  item,
  savedId,
  settings,
  pageCount: null,
  page: pageOf(state.windows, item),
  slides: null,
  error: null
})

// Saved files and websites. None of these may touch `live` or `mode`.

export function changeSaved(state: AppState, savedId: string | null, patch: Partial<SavedItem>): AppState {
  if (!state.saved.some((e) => e.id === savedId)) return state
  return { ...state, saved: state.saved.map((e) => (e.id === savedId ? { ...e, ...patch } : e)) }
}

export function addSaved(state: AppState, items: SavedItem[]): AppState {
  return items.length ? { ...state, saved: [...state.saved, ...items] } : state
}

/** Something already on the wall stays there. */
export function removeSaved(state: AppState, savedId: string): AppState {
  if (!state.saved.some((e) => e.id === savedId)) return state
  return {
    ...state,
    saved: state.saved.filter((e) => e.id !== savedId),
    preview: state.preview?.savedId === savedId ? null : state.preview
  }
}

// Preparing. None of these may touch `live` or `mode`.

export function prepare(state: AppState, item: ContentItem, settings = defaultSettings): AppState {
  return { ...state, preview: newSlot(state, item, settings), notice: null }
}

export function previewSaved(state: AppState, savedId: string, item: ContentItem): AppState {
  const saved = state.saved.find((e) => e.id === savedId)
  if (!saved) throw new Error('That item was removed.')
  return { ...state, preview: newSlot(state, item, saved.settings, savedId), notice: null }
}

export function clearPreview(state: AppState): AppState {
  return state.preview ? { ...state, preview: null } : state
}

// Output

export function show(state: AppState): AppState {
  requireWall(state)
  if (!state.preview) throw new Error('Prepare something in PREVIEW first.')
  if (state.preview.error) throw new Error('The item in PREVIEW could not be loaded.')
  if (isOpening(state.preview)) throw new Error('PowerPoint is still opening this presentation. Try again in a moment.')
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
    // Until the PDF has loaded, any page could be valid.
    page: clamp(Math.round(merged.page), 1, slot.pageCount ?? Infinity)
  }
  const next = { ...state, [target]: { ...slot, settings } }
  // Preparing is remembered for next time. Adjusting what is live is not.
  return target === 'preview' ? changeSaved(next, slot.savedId, { settings }) : next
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
  return updateItem(state, report.itemId, (slot) => {
    const pageCount = report.pageCount ?? slot.pageCount
    return {
      ...slot,
      pageCount,
      error: report.error ?? slot.error,
      settings: {
        ...slot.settings,
        paused: report.ended ?? slot.settings.paused,
        page: Math.min(slot.settings.page, pageCount ?? Infinity)
      }
    }
  })
}

/** PowerPoint has the deck open, and its slides can now be captured from this address. */
export function deckOpened(state: AppState, itemId: string, url: string): AppState {
  return updateItem(state, itemId, (slot) => ({ ...slot, item: { ...slot.item, url } }))
}

export function setSlides(state: AppState, itemId: string, slides: SlidesInfo): AppState {
  return updateItem(state, itemId, (slot) => ({ ...slot, slides }))
}

/** Follows a mirrored browser's page as its window is resized or goes full screen. */
export function setWindows(state: AppState, windows: WindowInfo[]): AppState {
  const update = (slot: Slot | null): Slot | null => {
    // Keep the last known area while the window is minimized or gone.
    const page = slot && pageOf(windows, slot.item)
    return !page || JSON.stringify(page) === JSON.stringify(slot.page) ? slot : { ...slot, page }
  }
  return { ...state, windows, windowsError: null, preview: update(state.preview), live: update(state.live) }
}

export function clearError(state: AppState, itemId: string): AppState {
  return updateItem(state, itemId, (slot) => ({ ...slot, error: null }))
}

export function setTitle(state: AppState, itemId: string, title: string): AppState {
  const next = updateItem(state, itemId, (slot) => ({ ...slot, item: { ...slot.item, title } }))
  // Name a saved website after its first page, not after wherever it is browsed to later.
  const slot = [state.preview, state.live].find((s) => s?.item.id === itemId)
  const saved = state.saved.find((e) => e.id === slot?.savedId)
  return slot && saved && saved.title === URL.parse(slot.item.url)?.host ? changeSaved(next, saved.id, { title }) : next
}
