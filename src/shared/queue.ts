import type { AppState, QueueEntry } from './types'

/** The entry Show Next would show: the one after the last shown, or the first. */
export function nextEntry({ queue, lastShownId }: Pick<AppState, 'queue' | 'lastShownId'>): QueueEntry | null {
  return queue[queue.findIndex((entry) => entry.id === lastShownId) + 1] ?? null
}
