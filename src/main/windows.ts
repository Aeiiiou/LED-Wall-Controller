import { join } from 'node:path'
import { BrowserWindow, type WebPreferences } from 'electron'

export type PageName = 'control' | 'output'

const webPreferences = (page: PageName): WebPreferences => ({
  preload: join(import.meta.dirname, `../preload/${page}.cjs`),
  contextIsolation: true,
  sandbox: true,
  nodeIntegration: false
})

/** Loads a bundled page and pins the window to it: no popups, no navigation. */
function loadPage(win: BrowserWindow, page: PageName): void {
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (event) => event.preventDefault())

  const devServer = process.env['ELECTRON_RENDERER_URL']
  const loading = devServer
    ? win.loadURL(`${devServer}/${page}/index.html`)
    : win.loadFile(join(import.meta.dirname, `../renderer/${page}/index.html`))
  loading.catch((error: unknown) => {
    if (!win.isDestroyed()) console.error(`Could not load the ${page} page`, error)
  })
}

export function createControlWindow(): BrowserWindow {
  const win = new BrowserWindow({
    title: 'WallControl',
    width: 1100,
    height: 720,
    minWidth: 760,
    minHeight: 560,
    show: false,
    backgroundColor: '#0a0a0a',
    autoHideMenuBar: true,
    webPreferences: webPreferences('control')
  })
  win.once('ready-to-show', () => win.show())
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
    webPreferences: { ...webPreferences('output'), backgroundThrottling: false }
  })
  loadPage(win, 'output')
  return win
}
