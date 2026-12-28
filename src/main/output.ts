import type { BrowserWindow } from 'electron'
import { Channels } from '../shared/channels'
import type { AppState, OutputState, Rect } from '../shared/types'
import { initialState, isOnWall } from './state'
import { createOutputWindow } from './windows'

const sameRect = (a: Rect, b: Rect): boolean =>
  a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height

/**
 * Makes the real output window match the state. The window exists while something is
 * loaded, and is visible only while the state says it is on the wall.
 */
export class OutputController {
  private win: BrowserWindow | null = null
  private ready = false
  private state = initialState

  /** onLost runs when the window disappears without the state asking for it. */
  constructor(private readonly onLost: () => void) {}

  get window(): BrowserWindow | null {
    return this.win
  }

  get outputState(): OutputState {
    return { mode: this.state.mode, slot: this.state.live }
  }

  sync(state: AppState): void {
    this.state = state
    if (!state.live && state.mode !== 'black') {
      const win = this.win
      this.win = null
      win?.destroy()
      return
    }

    const win = this.win ?? this.open()
    win.webContents.send(Channels.outputState, this.outputState)
    this.position(win)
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
    win.once('ready-to-show', () => {
      if (this.win !== win) return
      this.ready = true
      this.position(win)
    })
    return win
  }

  private position(win: BrowserWindow): void {
    const wall = this.state.displays.find((d) => d.id === this.state.wallId)
    if (!wall || !isOnWall(this.state.mode)) {
      win.hide()
      return
    }
    // Crossing to a display with another scale factor can resize the window as it
    // lands, so check the bounds again once it is on the target display.
    win.setBounds(wall.bounds)
    if (!sameRect(win.getBounds(), wall.bounds)) win.setBounds(wall.bounds)

    if (this.ready && !win.isVisible()) {
      // Above the taskbar and other windows, without stealing focus.
      win.setAlwaysOnTop(true, 'screen-saver')
      win.showInactive()
    }
  }
}
