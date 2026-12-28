import { describe, expect, it, vi } from 'vitest'
import { SlideDecks } from '../src/main/slides'
import { applyDisplays, applyReport, black, clearPreview, deckOpened, initialState, prepare, restore, setSlides, setWindows, show } from '../src/main/state'
import type { AppState, DisplayInfo, WindowInfo } from '../src/shared/types'
import { captureId } from '../src/shared/windows'

const display = (id: number, width = 100): DisplayInfo => ({
  id, label: '', bounds: { x: 0, y: 0, width, height: 50 }, scaleFactor: 1, isPrimary: id === 0
})
const ready = applyDisplays(initialState, [display(0), display(1)])
const deck = (id: string, base: AppState = ready): AppState => prepare(base, { id, kind: 'slides', title: id, url: '' })
const flush = () => new Promise((resolve) => setTimeout(resolve))

describe('slides in the state', () => {
  it('can’t be shown until PowerPoint has opened them', () => {
    expect(() => show(deck('a'))).toThrow('still opening')
    expect(show(deckOpened(deck('a'), 'a', captureId(5)))).toMatchObject({ mode: 'live', live: { item: { url: 'window:5:0' } } })
  })

  it('ignores news about a deck that was replaced', () => {
    const state = deck('b')
    expect(deckOpened(state, 'a', 'x')).toBe(state)
    expect(setSlides(state, 'a', { slide: 1, count: 2, notes: '', nextImage: null })).toBe(state)
  })
})

describe('a mirrored browser’s page', () => {
  const page = { x: 0, y: 0.1, width: 1, height: 0.9 }
  const browser: WindowInfo = { hwnd: 7, title: '', app: '', minimized: false, covered: false, page }
  const item = { id: 'w', kind: 'window' as const, title: '', url: captureId(7) }

  it('is known from the start, follows changes, and is kept while minimized', () => {
    let state = prepare(setWindows(ready, [browser]), item)
    expect(state.preview?.page).toEqual(page)
    const full = { x: 0, y: 0, width: 1, height: 1 }
    state = setWindows(state, [{ ...browser, page: full }])
    expect(state.preview?.page).toEqual(full)
    expect(setWindows(state, [{ ...browser, minimized: true, page: null }]).preview?.page).toEqual(full)
    expect(setWindows(state, []).preview).toBe(state.preview)
  })
})

describe('SlideDecks', () => {
  function setup(openShow = (id: string): Promise<number> => Promise.resolve(id.charCodeAt(0))) {
    const log: string[] = []
    let state = ready
    const done = Promise.resolve()
    const decks = new SlideDecks(
      {
        openShow: (id, path, size) => (log.push(`open ${id} ${path} ${size.width}`), openShow(id)),
        resizeShow: (id, size) => (log.push(`resize ${id} ${size.width}`), done),
        controlShow: (id, action) => (log.push(`${action} ${id}`), done),
        closeShow: (id) => (log.push(`close ${id}`), done)
      },
      (id) => `${id}.pptx`,
      (bounds) => bounds,
      {
        opened: (id, hwnd) => set(deckOpened(state, id, captureId(hwnd))),
        changed: (id, { slide, count, notes, nextImage }) => set(setSlides(state, id, { slide, count, notes, nextImage })),
        failed: (id, error) => set(applyReport(state, { itemId: id, error }))
      }
    )
    const set = (next: AppState): void => {
      state = next
      decks.sync(state)
    }
    return { log, decks, set, get: () => state }
  }

  it('opens while preparing, and runs only while live', async () => {
    const { log, set, get } = setup()
    set(deck('a'))
    await flush()
    expect(log).toEqual(['open a a.pptx 100'])
    set(show(get()))
    set(black(get()))
    set(restore(get()))
    expect(log.slice(1)).toEqual(['run a', 'pause a', 'run a'])
  })

  it('closes a deck replaced while it was still opening', async () => {
    const { log, set, get } = setup()
    set(deck('a'))
    set(clearPreview(get()))
    await flush()
    expect(get().preview).toBeNull()
    // Only once the pages have had time to stop capturing it.
    expect(log).toEqual(['open a a.pptx 100'])
    await vi.waitFor(() => expect(log).toEqual(['open a a.pptx 100', 'close a']))
  })

  it('follows the size of the wall', async () => {
    const { log, set, get } = setup()
    set(deck('a'))
    await flush()
    set(applyDisplays(get(), [display(0), display(1, 300)]))
    expect(log).toContain('resize a 300')
  })

  it('reports a failure once, and opens the deck again when asked', async () => {
    let broken = true
    const { log, set, get } = setup((id) => (broken ? Promise.reject(new Error('No PowerPoint')) : Promise.resolve(id.length)))
    set(deck('a'))
    await flush()
    expect(get().preview?.error).toBe('No PowerPoint')
    broken = false
    set(deck('b', get()))
    await flush()
    expect(get().preview).toMatchObject({ error: null, item: { url: 'window:1:0' } })
    expect(log.filter((l) => l.startsWith('open'))).toHaveLength(2)
  })

  it('reports decks lost to PowerPoint closing or the helper stopping', async () => {
    const { decks, set, get } = setup()
    set(deck('a'))
    await flush()
    decks.receive({ show: 'a', closed: true, slide: 0, count: 0, notes: '', nextImage: null })
    expect(get().preview?.error).toContain('PowerPoint closed')
    set(deck('b'))
    await flush()
    decks.reset()
    expect(get().preview?.error).toContain('stopped')
  })
})
