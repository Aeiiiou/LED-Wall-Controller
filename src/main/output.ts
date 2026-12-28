import type { BrowserWindow } from 'electron'
import { Channels } from '../shared/channels'
import type { AppState, Rect } from '../shared/types'
import { createOutputWindow } from './windows'

const sameRect = (a: Rect, b: Rect): boolean =>
  a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height

/** Makes the real output window match the state. The window exists only while output is open. */
export class OutputController {
  private win: BrowserWindow | null = null

  /** onLost runs when the window disappears without the state asking for it. */
  constructor(private readonly onLost: () => void) {}

  get window(): BrowserWindow | null {
    return this.win
  }

  sync(state: AppState): void {
    const wall = state.displays.find((d) => d.id === state.wallId)
    if (state.mode === 'closed' || !wall) {
      const win = this.win
      this.win = null
      win?.destroy()
      return
    }

    if (!this.win) this.open(wall.bounds)
    else {
      this.place(this.win, wall.bounds)
      this.win.webContents.send(Channels.mode, state.mode)
    }
  }

  private open(bounds: Rect): void {
    const win = createOutputWindow()
    this.win = win
    this.place(win, bounds)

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
      // Above the taskbar and other windows, without stealing focus.
      win.setAlwaysOnTop(true, 'screen-saver')
      win.showInactive()
    })
  }

  private place(win: BrowserWindow, bounds: Rect): void {
    win.setBounds(bounds)
    // Crossing to a display with another scale factor can resize the window as it
    // lands, so apply the bounds again now that it is on the target display.
    if (!sameRect(win.getBounds(), bounds)) win.setBounds(bounds)
  }
}
