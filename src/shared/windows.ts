export const APP_CLOSED = 'This app was closed.'

/** Chromium's name for a window it can capture. */
export const captureId = (hwnd: number): string => `window:${hwnd}:0`

export function hwndOf(url: string): number | null {
  const match = /^window:(\d+):0$/.exec(url)
  return match ? Number(match[1]) : null
}
