import { describe, expect, it } from 'vitest'
import { addEntries, applyDisplays, applyReport, black, defaultSettings, hide, initialState, prepare, restore, setSettings, show, stop } from '../src/main/state'
import { findWindow, type OpenWindow, parseSavedWindow } from '../src/main/window-match'
import { WindowMover } from '../src/main/window-mover'
import type { AppState, DisplayInfo } from '../src/shared/types'
import { captureId, hwndOf } from '../src/shared/windows'

const win = (hwnd: number, exe: string, title: string): OpenWindow => ({ hwnd, exe, title, app: '', minimized: false, covered: false, page: null })

describe('findWindow', () => {
  const word = 'C:\\Office\\WORD.EXE'
  const open = [win(1, word, 'One'), win(2, word, 'Two'), win(3, 'C:\\calc.exe', 'Calc')]

  it('prefers the same window, then the same title', () => {
    expect(findWindow(open, { exe: word, title: 'Two' }, 1)?.hwnd).toBe(1)
    expect(findWindow(open, { exe: word.toLowerCase(), title: 'Two' })?.hwnd).toBe(2)
  })

  it('accepts a changed title only when the app has one window', () => {
    expect(findWindow(open, { exe: 'C:\\calc.exe', title: 'Old' })?.hwnd).toBe(3)
    expect(findWindow(open, { exe: word, title: 'Old' })).toBeNull()
  })

  it('never guesses between windows with the same title, such as Canva’s audience and presenter views', () => {
    const same = [win(1, word, 'Deck'), win(2, word, 'Deck')]
    expect(findWindow(same, { exe: word, title: 'Deck' })).toBeNull()
    expect(findWindow(same, { exe: word, title: 'Deck' }, 2)?.hwnd).toBe(2)
  })

  it('never guesses between Store apps, reused handles or unknown programs', () => {
    const host = 'C:\\Windows\\System32\\ApplicationFrameHost.exe'
    expect(findWindow([win(1, host, 'Photos')], { exe: host, title: 'Clock' })).toBeNull()
    expect(findWindow([win(1, 'C:\\other.exe', 'x')], { exe: word, title: 'x' }, 1)).toBeNull()
    expect(findWindow([win(1, '', 'x')], { exe: '', title: 'y' })).toBeNull()
  })

  it('reads saved windows and capture ids safely', () => {
    expect(parseSavedWindow('{"exe":"a","title":"b"}')).toEqual({ exe: 'a', title: 'b' })
    for (const bad of ['', '{}', 'null', '{"exe":1,"title":"b"}']) expect(parseSavedWindow(bad)).toBeNull()
    expect(hwndOf(captureId(42))).toBe(42)
    expect(hwndOf('screen:0:0')).toBeNull()
  })
})

describe('WindowMover', () => {
  const display = (id: number, isPrimary: boolean): DisplayInfo => ({
    id, label: '', bounds: { x: id * 100, y: 0, width: 100, height: 50 }, scaleFactor: 1, isPrimary
  })
  const displays = [display(0, true), display(1, false)]
  const ready = applyDisplays(initialState, displays)
  const app = (hwnd: number, base: AppState = ready): AppState =>
    show(setSettings(prepare(base, { id: `i${hwnd}`, kind: 'window', title: '', url: captureId(hwnd) }), 'preview', { place: 'move' }))

  function setup(fail = false) {
    const log: string[] = []
    let settled = 0
    const mover = new WindowMover(
      {
        move: async (hwnd, b) => { log.push(`move ${hwnd} ${b.x}`); if (fail) throw new Error('refused') },
        return: async (hwnd) => void log.push(`return ${hwnd}`)
      },
      (b) => ({ ...b, x: b.x * 2 }),
      { settled: () => settled++, failed: (id, message) => log.push(`failed ${id} ${message}`) }
    )
    const sync = async (state: AppState) => { mover.sync(state); const early = mover.isPlaced; await new Promise((r) => setTimeout(r)); return early }
    return { log, mover, sync, settled: () => settled }
  }

  it('uncovers the wall only after the move, and keeps the app there under black', async () => {
    const { log, mover, sync, settled } = setup()
    expect(await sync(app(7))).toBe(false)
    expect([mover.isPlaced, settled(), log]).toEqual([true, 1, ['move 7 200']])
    await sync(black(app(7)))
    expect(log).toEqual(['move 7 200'])
  })

  it.each([['hide', hide], ['stop', stop], ['unplug', (s: AppState) => applyDisplays(s, [display(0, true)])], [
    'mirror instead', (s: AppState) => setSettings(s, 'live', { place: 'mirror' })
  ], ['closed app', (s: AppState) => applyReport(s, { itemId: 'i7', error: 'closed' })]])('returns the app on %s', async (_name, change) => {
    const { log, mover, sync } = setup()
    await sync(app(7))
    await sync(change(app(7)))
    expect([mover.isPlaced, log]).toEqual([false, ['move 7 200', 'return 7']])
  })

  it('moves it again on restore, and swaps one app for another', async () => {
    const { log, sync } = setup()
    await sync(app(7))
    await sync(hide(app(7)))
    await sync(restore(hide(app(7))))
    await sync(app(8, app(7)))
    expect(log).toEqual(['move 7 200', 'return 7', 'move 7 200', 'return 7', 'move 8 200'])
  })

  it('leaves nothing behind when changes arrive faster than moves finish', async () => {
    const { log, mover, sync } = setup()
    mover.sync(app(7))
    mover.sync(app(8))
    await sync(stop(app(8)))
    expect(mover.isPlaced).toBe(false)
    expect(log.filter((l) => l.startsWith('move')).length).toBe(log.filter((l) => l.startsWith('return')).length)
  })

  it('stays covered and reports it when a move fails', async () => {
    const { log, mover, sync } = setup(true)
    await sync(app(7))
    expect([mover.isPlaced, log]).toEqual([false, ['move 7 200', 'failed i7 refused']])
  })

  it('does nothing while an app is only queued, prepared or mirrored', async () => {
    const { log, sync } = setup()
    await sync(addEntries(ready, [{ id: 'q', kind: 'window', title: '', settings: { ...defaultSettings, place: 'move' }, missing: false }]))
    await sync(prepare(ready, { id: 'i', kind: 'window', title: '', url: captureId(7) }))
    await sync(show(prepare(ready, { id: 'i', kind: 'window', title: '', url: captureId(7) })))
    expect(log).toEqual([])
  })
})
