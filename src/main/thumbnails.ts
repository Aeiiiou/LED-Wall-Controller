import { app, desktopCapturer, type NativeImage, nativeImage, type WebContents } from 'electron'
import type { AppState, CardPicture } from '../shared/types'
import { hwndOf } from '../shared/windows'
import type { Library } from './library'

const SIZE = { width: 400, height: 225 }
const JPEG_QUALITY = 75
/** Windows often fails the first time, while it is still making the picture. */
const MAX_TRIES = 5

type Look = Omit<CardPicture, 'key'>

const jpeg = (image: NativeImage): string => `data:image/jpeg;base64,${image.toJPEG(JPEG_QUALITY).toString('base64')}`

/** Small pictures of everything the operator can choose. Kept in memory only. */
export class Thumbnails {
  /** The last picture of each open window, since a minimized one has no current picture. */
  private readonly windows = new Map<number, string>()
  private readonly files = new Map<string, { look: Look; tries: number }>()
  private readonly sites = new Map<string, string>()
  private readonly icons = new Map<string, string | null>()
  private reading: Promise<CardPicture[]> | null = null

  constructor(
    private readonly library: Library,
    private readonly state: () => AppState,
    private readonly siteContents: (itemId: string) => WebContents | null
  ) {}

  /** Calls made while one is running share its result. */
  read(): Promise<CardPicture[]> {
    this.reading ??= this.readAll().finally(() => (this.reading = null))
    return this.reading
  }

  private async readAll(): Promise<CardPicture[]> {
    await Promise.all([
      this.captureWindows().catch((error: unknown) => console.error('Could not take pictures of open windows', error)),
      this.captureSites()
    ])
    const windows = this.library.openWindows.map(async ({ hwnd, exe }): Promise<CardPicture> => {
      const picture = this.windows.get(hwnd) ?? null
      return { key: String(hwnd), picture, icon: picture ? null : await this.icon(exe) }
    })
    const saved = this.library.savedSources.map(async ({ id, kind, source }): Promise<CardPicture> => {
      if (kind === 'website') return { key: id, picture: this.sites.get(id) ?? null, icon: null }
      return { key: id, ...(await this.file(id, source)) }
    })
    return Promise.all([...saved, ...windows])
  }

  private async captureWindows(): Promise<void> {
    const sources = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: SIZE })
    const open = new Set(this.library.openWindows.map((w) => w.hwnd))
    for (const { id, thumbnail } of sources) {
      const hwnd = hwndOf(id)
      if (hwnd !== null && open.has(hwnd) && !thumbnail.isEmpty()) this.windows.set(hwnd, jpeg(thumbnail))
    }
    for (const hwnd of this.windows.keys()) if (!open.has(hwnd)) this.windows.delete(hwnd)
  }

  /** A website can only be pictured while it is loaded, and keeps that picture afterwards. */
  private async captureSites(): Promise<void> {
    const { preview, live } = this.state()
    for (const slot of [preview, live]) {
      if (slot?.item.kind !== 'website' || !slot.savedId || slot.error) continue
      const image = await this.siteContents(slot.item.id)?.capturePage().catch(() => null)
      if (image && !image.isEmpty()) this.sites.set(slot.savedId, jpeg(image.resize({ width: SIZE.width })))
    }
  }

  /** The same picture File Explorer shows, or the file's icon. */
  private async file(id: string, path: string): Promise<Look> {
    const known = this.files.get(id)
    if (known && (known.look.picture || known.tries >= MAX_TRIES)) return known.look
    const image = await nativeImage.createThumbnailFromPath(path, SIZE).catch(() => null)
    const look = image && !image.isEmpty() ? { picture: image.toDataURL(), icon: null } : { picture: null, icon: await this.icon(path) }
    this.files.set(id, { look, tries: (known?.tries ?? 0) + 1 })
    return look
  }

  private async icon(path: string): Promise<string | null> {
    const known = this.icons.get(path)
    if (known !== undefined || !path) return known ?? null
    const icon = await app.getFileIcon(path, { size: 'large' }).then(
      (image) => (image.isEmpty() ? null : image.toDataURL()),
      () => null
    )
    this.icons.set(path, icon)
    return icon
  }
}
