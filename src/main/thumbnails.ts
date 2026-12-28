import { app, desktopCapturer } from 'electron'
import type { WindowPicture } from '../shared/types'
import { hwndOf } from '../shared/windows'
import type { OpenWindow } from './window-match'

const SIZE = { width: 400, height: 225 }
const JPEG_QUALITY = 75

/** Small pictures of other apps' windows, for the operator to choose from. Kept in memory only. */
export class Thumbnails {
  /** The last picture of each open window, since a minimized one has no current picture. */
  private readonly latest = new Map<number, string>()
  private readonly icons = new Map<string, string | null>()
  private reading: Promise<WindowPicture[]> | null = null

  constructor(private readonly windows: () => OpenWindow[]) {}

  /** Calls made while one is running share its result. */
  read(): Promise<WindowPicture[]> {
    this.reading ??= this.capture().finally(() => (this.reading = null))
    return this.reading
  }

  private async capture(): Promise<WindowPicture[]> {
    const sources = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: SIZE })
    const windows = this.windows()
    const open = new Set(windows.map((w) => w.hwnd))
    for (const { id, thumbnail } of sources) {
      const hwnd = hwndOf(id)
      if (hwnd === null || !open.has(hwnd) || thumbnail.isEmpty()) continue
      this.latest.set(hwnd, `data:image/jpeg;base64,${thumbnail.toJPEG(JPEG_QUALITY).toString('base64')}`)
    }
    for (const hwnd of this.latest.keys()) if (!open.has(hwnd)) this.latest.delete(hwnd)
    return Promise.all(
      windows.map(async ({ hwnd, exe }) => {
        const picture = this.latest.get(hwnd) ?? null
        return { hwnd, picture, icon: picture ? null : await this.icon(exe) }
      })
    )
  }

  private async icon(exe: string): Promise<string | null> {
    const known = this.icons.get(exe)
    if (known !== undefined || !exe) return known ?? null
    const icon = await app.getFileIcon(exe, { size: 'large' }).then(
      (image) => (image.isEmpty() ? null : image.toDataURL()),
      () => null
    )
    this.icons.set(exe, icon)
    return icon
  }
}
