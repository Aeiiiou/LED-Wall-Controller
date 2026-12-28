import type { BrowserWindow } from 'electron'
import { Channels } from '../shared/channels'
import type { AppState, OutputState, Rect, Slot } from '../shared/types'
import { initialState, isOnWall } from './state'
import { createOutputWindow } from './windows'

/** The wall page has no use for the presenter's notes, so it never gets them. */
const forWall = (slot: Slot | null): Slot | null => slot && { ...slot, slides: null }

const sameRect = (a: Rect, b: Rect): boolean =>
  a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height

/**
 * Makes the real output window match the state. It is created once and kept hidden while
 * unused, because starting it can take seconds on a busy laptop and SHOW must be instant.
 */
export class OutputController {
  private win: BrowserWindow | null = null
  private ready = false
  private state = initialState

  /** onLost runs when the window disappears without the state asking for it. */
  constructor(
    private readonly onLost: () => void,
    /** True once the live app's own window is on the wall, so the output must not cover it. */
    private readonly isAppOnWall: () => boolean
  ) {}

  get window(): BrowserWindow | null {
    return this.win
  }

  get outputState(): OutputState {
    return { mode: this.state.mode, slot: forWall(this.state.live), next: forWall(this.state.preview) }
  }

  sync(state: AppState): void {
    this.state = state
    // After a crash, wait until it is needed again rather than reopening it in a loop.
    if (!this.win && !isOnWall(state.mode)) return
    const win = this.win ?? this.open()
    win.webContents.send(Channels.outputState, this.outputState)
    this.position(win)
  }

  /** Creates the hidden window ahead of its first use. */
  warmUp(): void {
    if (!this.win) this.open()
  }

  /** Covers or uncovers the wall after an app's window has moved. */
  refresh(): void {
    if (this.win) this.position(this.win)
  }

  seek(time: number): void {
    this.win?.webContents.send(Channels.outputSeek, time)
  }

  private open(): BrowserWindow {
    const win = createOutputWindow()
    this.win = win
    this.ready = false

    const lost = (): void => {
      if (this.win !== win) return
      this.win = null
      if (!win.isDestroyed()) win.destroy()
      this.onLost()
    }
    win.on('closed', lost)
    win.webContents.on('render-process-gone', lost)
    // Not ready-to-show: that waits for a first paint, which never comes if the window is
    // hidden straight away for a moved app. Both the window and the page start out black.
    win.webContents.once('did-finish-load', () => {
      if (this.win !== win) return
      this.ready = true
      this.position(win)
    })
    return win
  }

  private position(win: BrowserWindow): void {
    const wall = this.state.displays.find((d) => d.id === this.state.wallId)
    const uncovered = this.state.mode === 'live' && this.isAppOnWall()
    const visible = wall !== undefined && isOnWall(this.state.mode) && !uncovered
    if (!visible && win.isVisible()) win.hide()
    if (!wall) return
    // Done while hidden too, so what is loaded ahead has the right size. Crossing to a display with another scale factor can resize the window as it
    // lands, so check the bounds again once it is on the target display.
    if (!sameRect(win.getBounds(), wall.bounds)) win.setBounds(wall.bounds)
    if (!sameRect(win.getBounds(), wall.bounds)) win.setBounds(wall.bounds)

    if (visible && this.ready && !win.isVisible()) {
      // Above the taskbar and other windows, without stealing focus.
      win.setAlwaysOnTop(true, 'screen-saver')
      win.showInactive()
    }
  }
}
