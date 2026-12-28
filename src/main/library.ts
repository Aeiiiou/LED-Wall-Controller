import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { basename } from 'node:path'
import type { ContentItem, SavedItem, Settings } from '../shared/types'
import { captureId, hwndOf } from '../shared/windows'
import type { LibraryDb, SavedEntry } from './library-db'
import { createFileItem, fileKind } from './media'
import * as transitions from './state'
import type { Store } from './store'
import type { OpenWindow } from './window-helper'

const SAVE_DELAY_MS = 300

/** Loads whatever the operator picks into PREVIEW, and keeps added files and websites on disk. */
export class Library {
  /** File paths and addresses by saved item. Kept here so they never reach a page. */
  private readonly sources = new Map<string, string>()
  /** How each open window was last prepared. Forgotten once it closes. */
  private readonly windowSettings = new Map<number, Settings>()
  private windows: OpenWindow[] = []
  private written: SavedItem[]
  private timer: NodeJS.Timeout | null = null

  constructor(
    private readonly store: Store,
    private readonly db: LibraryDb | null,
    entries: SavedEntry[],
    /** Un-minimizes a window, since a minimized one has no picture. */
    private readonly reveal: (hwnd: number) => void
  ) {
    const saved = entries.map(({ source, ...item }) => {
      this.sources.set(item.id, source)
      return { ...item, missing: isMissing(item.kind, source) }
    })
    this.written = saved
    store.update((s) => ({ ...s, saved }))
    store.subscribe(({ saved, preview }) => {
      const hwnd = preview?.item.kind === 'window' ? hwndOf(preview.item.url) : null
      if (preview && hwnd !== null) this.windowSettings.set(hwnd, preview.settings)
      if (this.db && saved !== this.written) this.timer ??= setTimeout(() => this.flush(), SAVE_DELAY_MS)
    })
  }

  get openWindows(): OpenWindow[] {
    return this.windows
  }

  /** Files and websites with where they are, for making pictures of them. */
  get savedSources(): { id: string; kind: SavedItem['kind']; source: string }[] {
    return this.store.state.saved.map(({ id, kind }) => ({ id, kind, source: this.sources.get(id)! }))
  }

  addFiles(paths: string[]): void {
    this.add(paths.map((path) => this.create(fileKind(path), basename(path), path)))
  }

  addSite(address: string): void {
    this.add([this.create('website', new URL(address).host, address)])
  }

  /** Takes the latest list of open windows. */
  setWindows(windows: OpenWindow[]): void {
    this.windows = windows
    for (const hwnd of this.windowSettings.keys()) if (!windows.some((w) => w.hwnd === hwnd)) this.windowSettings.delete(hwnd)
    this.store.update((s) => transitions.setWindows(s, windows.map(({ exe: _, ...window }) => window)))
  }

  previewWindow(hwnd: number): void {
    const { preview } = this.store.state
    if (preview?.item.url === captureId(hwnd) && !preview.error) return
    const found = this.windows.find((w) => w.hwnd === hwnd)
    if (!found) throw new Error('That app is no longer open.')
    if (found.minimized) this.reveal(hwnd)
    const item: ContentItem = { id: randomUUID(), kind: 'window', title: found.title, url: captureId(hwnd) }
    this.store.update((s) => transitions.prepare(s, item, this.windowSettings.get(hwnd)))
  }

  previewSaved(savedId: string): void {
    const { preview } = this.store.state
    if (preview?.savedId === savedId && !preview.error) return
    const item = this.load(savedId)
    this.store.update((s) => transitions.previewSaved(s, savedId, item))
  }

  /** Saves now. Call before quitting. */
  flush(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    const { saved } = this.store.state
    if (!this.db || saved === this.written) return
    this.written = saved
    try {
      this.db.save(saved.map((item) => ({ ...item, source: this.sources.get(item.id)! })))
    } catch (error) {
      console.error('Could not save the files and websites', error)
      this.store.update((s) => ({ ...s, notice: 'Your files and websites could not be saved. Recent changes may be lost when you close WallControl.' }))
    }
  }

  private create(kind: SavedItem['kind'], title: string, source: string): SavedItem {
    const id = randomUUID()
    this.sources.set(id, source)
    return { id, kind, title, settings: transitions.defaultSettings, missing: false }
  }

  private add(items: SavedItem[]): void {
    this.store.update((s) => transitions.addSaved(s, items))
    if (items[0] && !this.store.state.preview) this.previewSaved(items[0].id)
  }

  private load(savedId: string): ContentItem {
    const item = this.store.state.saved.find((e) => e.id === savedId)
    const source = this.sources.get(savedId)
    if (!item || !source) throw new Error('That item was removed.')
    if (item.kind === 'website') return { id: randomUUID(), kind: 'website', title: item.title, url: source }

    const missing = isMissing(item.kind, source)
    if (missing !== item.missing) this.store.update((s) => transitions.changeSaved(s, savedId, { missing }))
    if (missing) throw new Error(`“${item.title}” can’t be found. Put the file back where it was, or remove its card.`)
    return createFileItem(source)
  }
}

const isMissing = (kind: SavedItem['kind'], source: string): boolean => kind !== 'website' && !existsSync(source)
