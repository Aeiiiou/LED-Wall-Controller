import type { ItemReport, PlaybackTime, Rect, Settings, SiteAction, SlideAction, Target } from '../shared/types'

/** Checks for everything that arrives over IPC or is typed by the user. */

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isBoolean = (v: unknown): v is boolean => typeof v === 'boolean'

function invalid(what: string): never {
  throw new Error(`Invalid ${what}.`)
}

export function parseNumber(v: unknown): number {
  return isNumber(v) ? v : invalid('number')
}

export function parseId(v: unknown): string {
  return typeof v === 'string' ? v : invalid('id')
}

export function parseTarget(v: unknown): Target {
  return v === 'preview' || v === 'live' ? v : invalid('target')
}

export function parseSiteAction(v: unknown): SiteAction {
  return v === 'reload' || v === 'back' || v === 'scroll-up' || v === 'scroll-down' ? v : invalid('website action')
}

export function parseSlideAction(v: unknown): SlideAction {
  return v === 'next' || v === 'previous' || v === 'first' ? v : invalid('slide action')
}

const settingChecks: Record<keyof Settings, (v: unknown) => boolean> = {
  paused: isBoolean,
  loop: isBoolean,
  volume: isNumber,
  fit: (v) => v === 'contain' || v === 'cover' || v === 'fill',
  page: isNumber,
  zoom: isNumber,
  place: (v) => v === 'mirror' || v === 'move',
  pageOnly: isBoolean
}

export function parseSettings(v: unknown): Partial<Settings> {
  if (!isRecord(v)) return invalid('settings')
  for (const [key, value] of Object.entries(v)) {
    if (!Object.hasOwn(settingChecks, key) || !settingChecks[key as keyof Settings](value)) invalid('settings')
  }
  return v as Partial<Settings>
}

export function parseRect(v: unknown): Rect | null {
  if (v === null) return null
  if (!isRecord(v)) return invalid('bounds')
  const { x, y, width, height } = v
  return isNumber(x) && isNumber(y) && isNumber(width) && isNumber(height) && width > 0 && height > 0
    ? { x, y, width, height }
    : invalid('bounds')
}

export function parseReport(v: unknown): ItemReport {
  if (!isRecord(v) || typeof v['itemId'] !== 'string') return invalid('report')
  const { itemId, pageCount, error, ended } = v
  const report: ItemReport = { itemId }
  if (pageCount !== undefined) {
    if (!Number.isInteger(pageCount) || (pageCount as number) < 1) invalid('report')
    report.pageCount = pageCount as number
  }
  if (error !== undefined) report.error = typeof error === 'string' ? error.slice(0, 300) : invalid('report')
  if (ended === true) report.ended = true
  return report
}

export function parseTime(v: unknown): PlaybackTime {
  if (!isRecord(v)) return invalid('time')
  const { itemId, time, duration } = v
  return typeof itemId === 'string' && isNumber(time) && isNumber(duration)
    ? { itemId, time, duration }
    : invalid('time')
}

/** Accepts "example.com" as well as full addresses. Only web pages are allowed. */
export function parseAddress(v: unknown): string {
  const text = typeof v === 'string' ? v.trim() : ''
  const hasScheme = /^[a-z][a-z\d+.-]*:(?!\d)/i.test(text)
  const url = URL.parse(hasScheme ? text : `https://${text}`)
  if (!text || !url || !isWebUrl(url.href)) throw new Error('Enter a web address, such as https://example.com.')
  return url.href
}

export const isWebUrl = (address: string): boolean => /^https?:\/\//i.test(address)
