import type { AppState, DisplayInfo } from '../shared/types'

/** Pure state transitions. Nothing here touches Electron, so every rule is unit-testable. */

export const initialState: AppState = { displays: [], wallId: null, mode: 'closed', notice: null }

const isExternal = (state: AppState, id: number | null): boolean =>
  state.displays.some((d) => d.id === id && !d.isPrimary)

export function applyDisplays(state: AppState, displays: DisplayInfo[]): AppState {
  const next = { ...state, displays }
  if (isExternal(next, state.wallId)) return next

  // The wall is gone (or became the primary display). Never fall over to another
  // screen while live: close, and only preselect a replacement if it is unambiguous.
  const external = displays.filter((d) => !d.isPrimary)
  const wallId = external.length === 1 ? external[0]!.id : null
  const notice =
    state.mode !== 'closed'
      ? 'The LED wall was disconnected, so the output was closed. Reconnect it and open the output again.'
      : state.notice
  return { ...next, wallId, mode: 'closed', notice }
}

export function selectWall(state: AppState, id: number): AppState {
  if (state.mode !== 'closed') throw new Error('Close the output before changing the LED wall.')
  if (!isExternal(state, id)) throw new Error('That display cannot be used as the LED wall.')
  return { ...state, wallId: id, notice: null }
}

export function openOutput(state: AppState): AppState {
  if (!isExternal(state, state.wallId)) throw new Error('No LED wall is selected.')
  return state.mode === 'closed' ? { ...state, mode: 'live', notice: null } : state
}

export function closeOutput(state: AppState): AppState {
  return { ...state, mode: 'closed', notice: null }
}

export function black(state: AppState): AppState {
  return state.mode === 'live' ? { ...state, mode: 'black' } : state
}

export function restore(state: AppState): AppState {
  return state.mode === 'black' ? { ...state, mode: 'live' } : state
}
