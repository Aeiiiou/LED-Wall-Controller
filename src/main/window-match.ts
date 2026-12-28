import type { WindowInfo } from '../shared/types'

/** A window as the helper reports it. The program's path stays in the main process. */
export interface OpenWindow extends WindowInfo {
  exe: string
}

/** What the queue saves about an app, since window handles don't outlive the app. */
export interface SavedWindow {
  exe: string
  title: string
}

/** Every Store app runs in this one program, so it can't tell them apart. */
const SHARED_HOST = /\\ApplicationFrameHost\.exe$/i

export function findWindow(open: OpenWindow[], saved: SavedWindow, lastHwnd?: number): OpenWindow | null {
  const sameApp = open.filter((w) => w.exe.toLowerCase() === saved.exe.toLowerCase())
  const exact = sameApp.find((w) => w.hwnd === lastHwnd) ?? sameApp.find((w) => w.title === saved.title)
  if (exact) return exact
  // Titles change with the open document, so accept the app's only window.
  return sameApp.length === 1 && saved.exe && !SHARED_HOST.test(saved.exe) ? sameApp[0]! : null
}

export function parseSavedWindow(source: string): SavedWindow | null {
  try {
    const { exe, title } = JSON.parse(source) as Partial<SavedWindow>
    return typeof exe === 'string' && typeof title === 'string' ? { exe, title } : null
  } catch {
    return null
  }
}
