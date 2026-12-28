import { type BrowserWindow, session, type WebContents, WebContentsView } from 'electron'
import type { AppState, Rect, SiteAction, Slot } from '../shared/types'
import { isWebUrl } from './validate'

interface Site {
  view: WebContentsView
  parent: BrowserWindow | null
  /** Repeats the last layout, which a page load can reset. */
  layout: () => void
}

interface SiteEvents {
  failed(itemId: string, message: string): void
  retrying(itemId: string): void
  title(itemId: string, title: string): void
}

const PARTITION = 'persist:websites'

/**
 * Runs each website in its own locked-down view. SHOW moves the same view from the
 * control window to the output window, so sign-ins and scroll position carry over.
 */
export class SiteViews {
  private readonly sites = new Map<string, Site>()
  private previewBounds: Rect | null = null

  constructor(
    private readonly control: () => BrowserWindow | null,
    private readonly output: () => BrowserWindow | null,
    private readonly events: SiteEvents
  ) {
    const websites = session.fromPartition(PARTITION)
    websites.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
    websites.setPermissionCheckHandler(() => false)
    websites.on('will-download', (event) => event.preventDefault())
  }

  /** Call before the output window may be destroyed. */
  release(state: AppState): void {
    const wanted = new Set([state.preview?.item.id, state.live?.item.id])
    for (const [id, site] of this.sites) {
      if (wanted.has(id)) continue
      this.sites.delete(id)
      this.move(site, null)
      if (!site.view.webContents.isDestroyed()) site.view.webContents.close()
    }
  }

  /** Call after the output window exists. */
  attach(state: AppState): void {
    const wall = state.displays.find((d) => d.id === state.wallId)?.bounds ?? { width: 1920, height: 1080 }

    if (state.preview?.item.kind === 'website') {
      const site = this.ensure(state.preview)
      this.move(site, this.control())
      const bounds = this.previewBounds
      site.view.setVisible(bounds !== null && state.preview.error === null)
      site.view.webContents.setAudioMuted(true)
      if (bounds) this.arrange(site, bounds, wall, state.preview.settings.zoom)
    }

    const output = this.output()
    if (state.live?.item.kind === 'website' && output) {
      const site = this.ensure(state.live)
      this.move(site, output)
      site.view.setVisible(state.mode === 'live' && state.live.error === null)
      site.view.webContents.setAudioMuted(state.mode !== 'live')
      const { width, height } = output.getContentBounds()
      this.arrange(site, { x: 0, y: 0, width, height }, { width, height }, state.live.settings.zoom)
    }
  }

  setPreviewBounds(bounds: Rect | null, state: AppState): void {
    this.previewBounds = bounds
    this.attach(state)
  }

  contents(itemId: string): WebContents | null {
    return this.sites.get(itemId)?.view.webContents ?? null
  }

  act(itemId: string, action: SiteAction): void {
    const contents = this.contents(itemId)
    if (!contents) return
    if (action === 'reload' || action === 'back') {
      this.events.retrying(itemId)
      if (action === 'back' && contents.navigationHistory.canGoBack()) contents.navigationHistory.goBack()
      else if (action === 'reload') contents.reload()
      return
    }
    const code = scrollScript(action === 'scroll-down' ? 1 : -1)
    contents.executeJavaScriptInIsolatedWorld(1000, [{ code }]).catch((error: unknown) => {
      console.error('Could not scroll the website', error)
    })
  }

  private ensure(slot: Slot): Site {
    const id = slot.item.id
    const existing = this.sites.get(id)
    if (existing) return existing

    const view = new WebContentsView({
      webPreferences: {
        partition: PARTITION,
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        backgroundThrottling: false
      }
    })
    const site: Site = { view, parent: null, layout: () => {} }
    this.sites.set(id, site)

    const contents = view.webContents
    const load = (url: string): void => {
      // Failures arrive through did-fail-load.
      contents.loadURL(url).catch(() => {})
    }
    // Links that want a new window open in place. Nothing may leave the web.
    contents.setWindowOpenHandler(({ url }) => {
      if (isWebUrl(url)) load(url)
      return { action: 'deny' }
    })
    contents.on('will-frame-navigate', (event) => {
      if (event.isMainFrame && !isWebUrl(event.url)) event.preventDefault()
    })
    contents.on('did-fail-load', (_event, code, _description, _url, isMainFrame) => {
      // -3 is a load the page or user replaced with another one.
      if (isMainFrame && code !== -3) {
        this.events.failed(id, 'The website could not be loaded. Check the address and the internet connection.')
      }
    })
    contents.on('render-process-gone', () => {
      if (this.sites.has(id)) this.events.failed(id, 'The website stopped working. Reload it to continue.')
    })
    contents.on('page-title-updated', (_event, title) => this.events.title(id, title))
    contents.on('dom-ready', () => site.layout())
    load(slot.item.url)
    return site
  }

  private move(site: Site, parent: BrowserWindow | null): void {
    if (site.parent === parent) return
    if (site.parent && !site.parent.isDestroyed()) site.parent.contentView.removeChildView(site.view)
    parent?.contentView.addChildView(site.view)
    site.parent = parent
  }

  /**
   * Lays the page out as if it filled the wall, then scales it into the container, so
   * PREVIEW matches LIVE. Normal page zoom is shared by every view of a site, so it
   * can't be used here.
   */
  private arrange(site: Site, container: Rect, wall: { width: number; height: number }, zoom: number): void {
    const viewSize = { width: Math.round(wall.width / zoom), height: Math.round(wall.height / zoom) }
    site.view.setBounds(container)
    site.layout = () => {
      if (site.view.webContents.isDestroyed()) return
      site.view.webContents.enableDeviceEmulation({
        screenPosition: 'desktop',
        screenSize: viewSize,
        viewPosition: { x: 0, y: 0 },
        deviceScaleFactor: 0,
        viewSize,
        scale: container.width / viewSize.width
      })
    }
    site.layout()
  }
}

/** Scrolls whatever is scrollable at the centre of the page, since many sites don't scroll the document. */
const scrollScript = (direction: 1 | -1): string => `(() => {
  const canScroll = (el) => el.scrollHeight > el.clientHeight + 1 && /auto|scroll|overlay/.test(getComputedStyle(el).overflowY)
  let el = document.elementFromPoint(innerWidth / 2, innerHeight / 2)
  while (el && !canScroll(el)) el = el.parentElement
  const target = el ?? document.scrollingElement
  target?.scrollBy({ top: ${direction} * innerHeight * 0.7, behavior: 'smooth' })
})()`
