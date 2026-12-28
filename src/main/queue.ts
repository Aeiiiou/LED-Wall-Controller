import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { basename } from 'node:path'
import { nextEntry } from '../shared/queue'
import type { ContentItem, QueueEntry } from '../shared/types'
import { captureId } from '../shared/windows'
import { createFileItem, fileKind } from './media'
import type { QueueDb, SavedQueue } from './queue-db'
import * as transitions from './state'
import type { Store } from './store'
import { findWindow, type OpenWindow, parseSavedWindow } from './window-match'

const SAVE_DELAY_MS = 300

/** Queue actions that need more than a state change: loading files, and saving to disk. */
export class Queue {
  /** File paths and addresses by entry id. Kept here so they never reach a page. */
  private readonly sources = new Map<string, string>()
  /** The window each app entry last used, while it stays open. */
  private readonly hwnds = new Map<string, number>()
  private windows: OpenWindow[] = []
  private saved: Pick<SavedQueue, 'lastShownId'> & { queue: QueueEntry[] }
  private timer: NodeJS.Timeout | null = null

  constructor(
    private readonly store: Store,
    private readonly db: QueueDb | null,
    { entries, lastShownId }: SavedQueue,
    /** Un-minimizes a window, since a minimized one has no picture. */
    private readonly reveal: (hwnd: number) => void
  ) {
    const queue = entries.map(({ source, ...entry }) => {
      this.sources.set(entry.id, source)
      return { ...entry, missing: !this.isAvailable(entry, source) }
    })
    this.saved = { queue, lastShownId }
    store.update((s) => ({ ...s, queue, lastShownId }))
    store.subscribe(({ queue, lastShownId }) => {
      if (!this.db || (queue === this.saved.queue && lastShownId === this.saved.lastShownId)) return
      this.timer ??= setTimeout(() => this.flush(), SAVE_DELAY_MS)
    })
  }

  get openWindows(): OpenWindow[] {
    return this.windows
  }

  addFiles(paths: string[]): void {
    this.add(paths.map((path) => this.createEntry(fileKind(path), basename(path), path)))
  }

  addSite(address: string): void {
    this.add([this.createEntry('website', new URL(address).host, address)])
  }

  addWindow(hwnd: number): void {
    const found = this.windows.find((w) => w.hwnd === hwnd)
    if (!found) throw new Error('That app is no longer open.')
    const { exe, title } = found
    const entry = this.createEntry('window', title, JSON.stringify({ exe, title }))
    this.hwnds.set(entry.id, hwnd)
    this.add([entry])
  }

  /** Takes the latest list of open windows, and marks queued apps that aren't open. */
  setWindows(windows: OpenWindow[]): void {
    this.windows = windows
    this.store.update((s) => {
      const isStale = (e: QueueEntry): boolean => e.kind === 'window' && e.missing === this.isAvailable(e, this.sources.get(e.id)!)
      return {
        ...transitions.setWindows(s, windows.map(({ exe: _, ...window }) => window)),
        queue: s.queue.some(isStale) ? s.queue.map((e) => (isStale(e) ? { ...e, missing: !e.missing } : e)) : s.queue
      }
    })
  }

  preview(entryId: string): void {
    const { preview } = this.store.state
    if (preview?.entryId === entryId && !preview.error) return
    const item = this.load(entryId)
    this.store.update((s) => transitions.previewEntry(s, entryId, item))
  }

  show(): void {
    this.store.update(transitions.show)
    this.prepareNext()
  }

  showNext(): void {
    const { preview, wallId } = this.store.state
    const next = nextEntry(this.store.state)
    if (!next) throw new Error('There is nothing left in the queue.')
    if (preview?.entryId === next.id || wallId === null) {
      this.show()
      return
    }
    const item = this.load(next.id)
    this.store.update((s) => transitions.showEntry(s, next.id, item))
    this.prepareNext()
  }

  /** Saves now. Call before quitting. */
  flush(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    const { queue, lastShownId } = this.store.state
    if (!this.db || (queue === this.saved.queue && lastShownId === this.saved.lastShownId)) return
    this.saved = { queue, lastShownId }
    try {
      this.db.save({ entries: queue.map((e) => ({ ...e, source: this.sources.get(e.id)! })), lastShownId })
    } catch (error) {
      console.error('Could not save the queue', error)
      this.store.update((s) => ({ ...s, notice: 'The queue could not be saved. Recent changes may be lost when you close WallControl.' }))
    }
  }

  private createEntry(kind: QueueEntry['kind'], title: string, source: string): QueueEntry {
    const id = randomUUID()
    this.sources.set(id, source)
    return { id, kind, title, settings: transitions.defaultSettings, missing: false }
  }

  private add(entries: QueueEntry[]): void {
    this.store.update((s) => transitions.addEntries(s, entries))
    if (entries[0] && !this.store.state.preview) this.preview(entries[0].id)
  }

  /** Has the next item ready in PREVIEW, unless the operator is preparing something there. */
  private prepareNext(): void {
    const next = nextEntry(this.store.state)
    if (!next || this.store.state.preview) return
    try {
      this.preview(next.id)
    } catch (error) {
      // The queue marks it as missing. What was just shown is unaffected.
      console.error('Could not prepare the next item', error)
    }
  }

  private load(entryId: string): ContentItem {
    const entry = this.store.state.queue.find((e) => e.id === entryId)
    const source = this.sources.get(entryId)
    if (!entry || !source) throw new Error('That item is no longer in the queue.')
    if (entry.kind === 'website') return { id: randomUUID(), kind: 'website', title: entry.title, url: source }

    const missing = !this.isAvailable(entry, source)
    if (missing !== entry.missing) this.store.update((s) => transitions.changeEntry(s, entryId, { missing }))
    if (entry.kind === 'window') {
      const found = this.findWindow(entry, source)
      if (!found) throw new Error(`“${entry.title}” can’t be found. Open it again, or add it again from Open apps.`)
      this.hwnds.set(entryId, found.hwnd)
      if (found.minimized) this.reveal(found.hwnd)
      return { id: randomUUID(), kind: 'window', title: found.title, url: captureId(found.hwnd) }
    }
    if (missing) throw new Error(`“${entry.title}” can’t be found. Put the file back where it was, or remove it from the queue.`)
    return createFileItem(source)
  }

  private isAvailable(entry: Pick<QueueEntry, 'id' | 'kind'>, source: string): boolean {
    if (entry.kind === 'website') return true
    return entry.kind === 'window' ? this.findWindow(entry, source) !== null : existsSync(source)
  }

  private findWindow({ id }: Pick<QueueEntry, 'id'>, source: string): OpenWindow | null {
    const saved = parseSavedWindow(source)
    return saved && findWindow(this.windows, saved, this.hwnds.get(id))
  }
}
