import type { Slot } from './types'

export const APP_CLOSED = 'This app was closed.'

/** Chromium's name for a window it can capture. */
export const captureId = (hwnd: number): string => `window:${hwnd}:0`

export function hwndOf(url: string): number | null {
  const match = /^window:(\d+):0$/.exec(url)
  return match ? Number(match[1]) : null
}

/** Whether PowerPoint is still opening the deck, so there is nothing to show yet. */
export const isOpening = ({ item }: Slot): boolean => item.kind === 'slides' && !item.url
