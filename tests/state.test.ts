import { describe, expect, it } from 'vitest'
import {
  applyDisplays, applyReport, black, clearPreview, hide, initialState, outputLost, prepare, restore, selectWall,
  setSettings, show, stop
} from '../src/main/state'
import type { ContentItem, ContentKind, DisplayInfo } from '../src/shared/types'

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
