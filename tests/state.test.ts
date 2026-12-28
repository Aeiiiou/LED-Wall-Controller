import { describe, expect, it } from 'vitest'
import {
  addEntries, applyDisplays, applyReport, black, clearPreview, defaultSettings, hide, initialState, moveEntry, outputLost,
  prepare, previewEntry, removeEntry, restore, selectWall, setSettings, setTitle, show, showEntry, stop
} from '../src/main/state'
import { nextEntry } from '../src/shared/queue'
import type { ContentItem, ContentKind, DisplayInfo, QueueEntry } from '../src/shared/types'

const display = (id: number, isPrimary = false): DisplayInfo => ({
  id,
  label: `Display ${id}`,
  bounds: { x: id * 1920, y: 0, width: 1920, height: 1080 },
  scaleFactor: 1,
  isPrimary
})
const item = (id: string, kind: ContentKind = 'image'): ContentItem => ({ id, kind, title: id, url: `x://${id}` })

const laptop = display(0, true)
const wall = display(1)
const projector = display(2)
const ready = applyDisplays(initialState, [laptop, wall])
const live = show(prepare(ready, item('a')))

describe('choosing the wall', () => {
  it('has no wall when only the laptop is connected', () => {
    const state = applyDisplays(initialState, [laptop])
    expect(state.wallId).toBeNull()
    expect(() => show(prepare(state, item('a')))).toThrow()
    expect(() => black(state)).toThrow()
  })

  it('preselects a single external display without showing anything', () => {
    expect(ready).toMatchObject({ wallId: wall.id, mode: 'off', live: null })
  })

  it('asks the user when there are several external displays', () => {
    const state = applyDisplays(initialState, [laptop, wall, projector])
    expect(state.wallId).toBeNull()
    expect(selectWall(state, projector.id).wallId).toBe(projector.id)
  })

  it('rejects the laptop, unknown displays, and changes while on the wall', () => {
    expect(() => selectWall(ready, laptop.id)).toThrow()
    expect(() => selectWall(ready, 99)).toThrow()
    const both = applyDisplays(live, [laptop, wall, projector])
    expect(both.wallId).toBe(wall.id)
    expect(() => selectWall(both, projector.id)).toThrow()
    expect(selectWall(hide(both), projector.id).wallId).toBe(projector.id)
  })
})

describe('preparing', () => {
  it('never changes what is live, in any mode', () => {
    for (const state of [live, black(live), hide(live)]) {
      const prepared = setSettings(prepare(state, item('b')), 'preview', { loop: true })
      expect(prepared.live).toBe(state.live)
      expect(prepared.mode).toBe(state.mode)
      expect(clearPreview(prepared)).toMatchObject({ live: state.live, mode: state.mode })
    }
    expect(prepare(ready, item('a')).mode).toBe('off')
  })
})

describe('output', () => {
  it('replaces the live item and empties PREVIEW on show, keeping prepared settings', () => {
    const state = show(setSettings(prepare(live, item('b')), 'preview', { fit: 'cover' }))
    expect(state).toMatchObject({ mode: 'live', preview: null, live: { item: { id: 'b' }, settings: { fit: 'cover' } } })
  })

  it('needs something loadable in PREVIEW to show', () => {
    expect(() => show(ready)).toThrow()
    expect(() => show(applyReport(prepare(ready, item('a')), { itemId: 'a', error: 'broken' }))).toThrow()
  })

  it('keeps content through black and hide, and restores it', () => {
    for (const state of [black(live), hide(live), hide(black(live)), black(hide(live))]) {
      expect(state.live).toBe(live.live)
      expect(restore(state).mode).toBe('live')
    }
  })

  it('can black out an empty wall and returns to off', () => {
    expect(black(ready).mode).toBe('black')
    expect(restore(black(ready)).mode).toBe('off')
    expect(hide(black(ready)).mode).toBe('off')
  })

  it('unloads on stop but keeps PREVIEW', () => {
    expect(stop(prepare(live, item('b')))).toMatchObject({ mode: 'off', live: null, preview: { item: { id: 'b' } } })
  })

  it('goes off with a notice if the output window dies', () => {
    const state = outputLost(live)
    expect(state).toMatchObject({ mode: 'off', live: null })
    expect(state.notice).toBeTruthy()
  })
})

describe('display changes while live', () => {
  it('hides with a notice, and keeps the content for Restore', () => {
    const lost = applyDisplays(live, [laptop])
    expect(lost).toMatchObject({ wallId: null, mode: 'hidden', live: live.live })
    expect(lost.notice).toBeTruthy()
    expect(() => restore(lost)).toThrow()

    const back = applyDisplays(lost, [laptop, wall])
    expect(back.mode).toBe('hidden')
    expect(restore(back).mode).toBe('live')
  })

  it('does not go live on another display', () => {
    const state = applyDisplays(applyDisplays(live, [laptop, wall, projector]), [laptop, projector])
    expect(state.mode).toBe('hidden')
  })

  it('goes off when only black was showing, or hidden if the wall becomes primary', () => {
    expect(applyDisplays(black(ready), [laptop]).mode).toBe('off')
    const swapped = [{ ...laptop, isPrimary: false }, { ...wall, isPrimary: true }]
    expect(applyDisplays(live, swapped).mode).toBe('hidden')
  })

  it('stays live with new bounds when the resolution changes', () => {
    const resized = { ...wall, bounds: { ...wall.bounds, width: 1280, height: 720 } }
    expect(applyDisplays(live, [laptop, resized])).toMatchObject({ mode: 'live', displays: [laptop, resized] })
  })
})

describe('settings and reports', () => {
  const pdf = applyReport(prepare(live, item('doc', 'pdf')), { itemId: 'doc', pageCount: 3 })

  it('clamps values', () => {
    const page = (n: number) => setSettings(pdf, 'preview', { page: n }).preview!.settings.page
    expect([page(0), page(2), page(9)]).toEqual([1, 2, 3])
    expect(setSettings(pdf, 'live', { volume: 5, zoom: 0 }).live!.settings).toMatchObject({ volume: 1, zoom: 0.25 })
  })

  it('carries the page to the wall', () => {
    expect(show(setSettings(pdf, 'preview', { page: 2 })).live).toMatchObject({ pageCount: 3, settings: { page: 2 } })
  })

  it('pauses when a video ends, and ignores reports about replaced items', () => {
    expect(applyReport(live, { itemId: 'a', ended: true }).live!.settings.paused).toBe(true)
    expect(applyReport(live, { itemId: 'old', error: 'x' })).toBe(live)
  })
})

describe('queue', () => {
  const entry = (id: string, kind: QueueEntry['kind'] = 'image'): QueueEntry => ({
    id, kind, title: id, settings: defaultSettings, missing: false
  })
  const ids = (state: { queue: QueueEntry[] }) => state.queue.map((e) => e.id).join('')
  const queued = addEntries(ready, [entry('a'), entry('b'), entry('c')])
  const shown = (id: string) => showEntry(queued, id, item(`load-${id}`))

  it('never changes what is live when adding, previewing, moving or removing', () => {
    const start = shown('a')
    let state = addEntries(start, [entry('d')])
    state = previewEntry(state, 'c', item('x'))
    state = moveEntry(state, 'd', 0)
    state = removeEntry(removeEntry(state, 'a'), 'b')
    expect(state.live).toBe(start.live)
    expect(state.mode).toBe('live')
    expect(addEntries(ready, [entry('a')]).mode).toBe('off')
  })

  it('reorders and clamps', () => {
    expect(ids(moveEntry(queued, 'a', 1))).toBe('bac')
    expect(ids(moveEntry(queued, 'c', 0))).toBe('cab')
    expect(ids(moveEntry(queued, 'a', 99))).toBe('bca')
    expect(ids(moveEntry(queued, 'c', -5))).toBe('cab')
  })

  it('goes through the queue in order and stops at the end', () => {
    expect(nextEntry(queued)?.id).toBe('a')
    expect(nextEntry(shown('a'))?.id).toBe('b')
    expect(nextEntry(shown('c'))).toBeNull()
    expect(nextEntry(ready)).toBeNull()
  })

  it('follows the new order after a move, and keeps its place after a removal', () => {
    expect(nextEntry(moveEntry(shown('a'), 'c', 1))?.id).toBe('c')
    expect(nextEntry(removeEntry(shown('b'), 'b'))?.id).toBe('c')
    expect(nextEntry(removeEntry(shown('a'), 'a'))?.id).toBe('b')
  })

  it('continues after an item shown from PREVIEW, but not after the test pattern', () => {
    const state = show(previewEntry(queued, 'b', item('x')))
    expect(nextEntry(state)?.id).toBe('c')
    expect(nextEntry(show(prepare(state, item('p', 'pattern'))))?.id).toBe('c')
  })

  it('leaves PREVIEW alone when showing directly, and needs a wall', () => {
    const state = showEntry(prepare(queued, item('own')), 'a', item('x'))
    expect(state).toMatchObject({ preview: { item: { id: 'own' } }, live: { entryId: 'a' }, mode: 'live' })
    expect(() => showEntry(applyDisplays(queued, [laptop]), 'a', item('x'))).toThrow()
  })

  it('clears PREVIEW when its entry is removed', () => {
    expect(removeEntry(previewEntry(queued, 'b', item('x')), 'b').preview).toBeNull()
  })

  it('remembers prepared settings but not changes made while live', () => {
    let state = setSettings(previewEntry(queued, 'a', item('x')), 'preview', { fit: 'cover' })
    expect(state.queue[0]!.settings.fit).toBe('cover')
    state = setSettings(show(state), 'live', { fit: 'fill' })
    expect(state.queue[0]!.settings.fit).toBe('cover')
    expect(previewEntry(state, 'a', item('y')).preview!.settings.fit).toBe('cover')
  })

  it('opens a PDF at its prepared page, limited to the pages it has', () => {
    const pdf = { ...entry('p', 'pdf'), settings: { ...defaultSettings, page: 9 } }
    const state = previewEntry(addEntries(ready, [pdf]), 'p', item('x', 'pdf'))
    expect(state.preview!.settings.page).toBe(9)
    expect(applyReport(state, { itemId: 'x', pageCount: 4 }).preview!.settings.page).toBe(4)
  })

  it('names a website after its first page only', () => {
    const site: ContentItem = { id: 'x', kind: 'website', title: 'example.com', url: 'https://example.com/' }
    let state = previewEntry(addEntries(ready, [{ ...entry('s', 'website'), title: 'example.com' }]), 's', site)
    state = setTitle(setTitle(state, 'x', 'Home'), 'x', 'Another page')
    expect(state.queue[0]!.title).toBe('Home')
    expect(state.preview!.item.title).toBe('Another page')
  })
})
