export interface ByteRange {
  start: number
  /** Inclusive */
  end: number
}

/**
 * Reads an HTTP Range header, which video seeking depends on. Returns null to send the
 * whole file (no header, or one we don't support) and 'invalid' if nothing can satisfy it.
 */
export function parseRange(header: string | null, size: number): ByteRange | null | 'invalid' {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header ?? '')
  if (!match) return null
  const [, from = '', to = ''] = match
  if (!from && !to) return null

  const start = from ? Number(from) : Math.max(0, size - Number(to))
  const end = from && to ? Math.min(Number(to), size - 1) : size - 1
  return start > end || start >= size ? 'invalid' : { start, end }
}
