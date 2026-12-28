import { join } from 'node:path'
import { BrowserWindow, type WebPreferences } from 'electron'
import { APP_ORIGIN } from './media'

export type PageName = 'control' | 'output'

const webPreferences = (page: PageName): WebPreferences => ({
  preload: join(import.meta.dirname, `../preload/${page}.cjs`),
  contextIsolation: true,
  sandbox: true,
  nodeIntegration: false,
  // Keep drawing at full speed while covered or in the background.
  backgroundThrottling: false
})

/** Loads a bundled page and pins the window to it: no popups, no navigation. */
function loadPage(win: BrowserWindow, page: PageName): void {
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (event) => event.preventDefault())

  const origin = process.env['ELECTRON_RENDERER_URL'] ?? APP_ORIGIN
  win.loadURL(`${origin}/${page}/index.html`).catch((error: unknown) => {
    if (!win.isDestroyed()) console.error(`Could not load the ${page} page`, error)
  })
}

export function createControlWindow(): BrowserWindow {
  const win = new BrowserWindow({
    title: 'WallControl',
    width: 1200,
    height: 800,
    minWidth: 1024,
    minHeight: 640,
    show: false,
    backgroundColor: '#0a0a0a',
    // Too slight to see. Browsers stop drawing behind a solid window, which would freeze a mirrored one.
    opacity: 0.999,
    autoHideMenuBar: true,
    webPreferences: webPreferences('control')
  })
  win.once('ready-to-show', () => win.maximize())
  loadPage(win, 'control')
  return win
}

export function createOutputWindow(): BrowserWindow {
  const win = new BrowserWindow({
    title: 'WallControl Output',
    show: false,
    frame: false,
    thickFrame: false,
    roundedCorners: false,
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    skipTaskbar: true,
    // Clicking the wall must not take keyboard focus from the control panel.
    focusable: false,
    backgroundColor: '#000000',
    webPreferences: {
      ...webPreferences('output'),
      autoplayPolicy: 'no-user-gesture-required'
    }
  })
  loadPage(win, 'output')
  return win
}
