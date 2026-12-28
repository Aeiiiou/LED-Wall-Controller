import { join } from 'node:path'
import { app, type BrowserWindow, screen, session } from 'electron'
import { Channels } from '../shared/channels'
import { APP_CLOSED, captureId, hwndOf } from '../shared/windows'
import { readDisplays, watchDisplays } from './displays'
import { registerIpc } from './ipc'
import { Library } from './library'
import { openLibrary } from './library-db'
import { addPicture, filePath, handleScheme, registerScheme, retainFiles } from './media'
import { OutputController } from './output'
import { SiteViews } from './sites'
import { SlideDecks } from './slides'
import { startSnapshots } from './snapshots'
import { applyDisplays, applyReport, clearError, deckOpened, outputLost, setSlides, setTitle } from './state'
import { Store } from './store'
import { Thumbnails } from './thumbnails'
import { WindowHelper } from './window-helper'
import { WindowMover } from './window-mover'
import { createControlWindow } from './windows'

let control: BrowserWindow | null = null
const helper = new WindowHelper()

function start(): void {
  handleScheme()

  const store = new Store()
  const output = new OutputController(
    () => store.update(outputLost),
    () => mover.isPlaced
  )
  const mover = new WindowMover(helper, (bounds) => screen.dipToScreenRect(null, bounds), {
    settled: () => output.refresh(),
    failed: (itemId, error) => store.update((s) => applyReport(s, { itemId, error }))
  })
  const decks = new SlideDecks(helper, filePath, (bounds) => screen.dipToScreenRect(null, bounds), {
    opened: (itemId, hwnd) => store.update((s) => deckOpened(s, itemId, captureId(hwnd))),
    changed: (itemId, { slide, count, notes, nextImage }) => {
      const picture = nextImage && addPicture(itemId, nextImage)
      store.update((s) => setSlides(s, itemId, { slide, count, notes, nextImage: picture }))
    },
    failed: (itemId, error) => store.update((s) => applyReport(s, { itemId, error }))
  })
  // The app's own pages may capture windows. Nothing else is allowed, including cameras and microphones.
  session.defaultSession.setPermissionRequestHandler((contents, permission, callback) =>
    callback(permission === 'display-capture' && (contents === control?.webContents || contents === output.window?.webContents))
  )
  const sites = new SiteViews(
    () => control,
    () => output.window,
    {
      failed: (itemId, error) => store.update((s) => applyReport(s, { itemId, error })),
      retrying: (itemId) => store.update((s) => clearError(s, itemId)),
      title: (itemId, title) => store.update((s) => setTitle(s, itemId, title))
    }
  )

  store.update((s) => applyDisplays(s, readDisplays()))
  watchDisplays((displays) => store.update((s) => applyDisplays(s, displays)))

  const { db, saved, notice } = openLibrary(join(app.getPath('userData'), 'wallcontrol.db'))
  const library = new Library(store, db, saved, (hwnd) => {
    helper.reveal(hwnd).catch((error: unknown) => console.error('Could not un-minimize a window', error))
  })
  if (notice) store.update((s) => ({ ...s, notice }))
  app.on('will-quit', () => {
    helper.stop()
    library.flush()
    db?.close()
  })

  const thumbnails = new Thumbnails(library, () => store.state, (itemId) => sites.contents(itemId))
  registerIpc({ store, library, output, sites, decks, thumbnails, control: () => control })

  control = createControlWindow()
  control.on('closed', () => {
    control = null
    app.quit()
  })

  store.subscribe((state) => {
    sites.release(state)
    mover.sync(state)
    decks.sync(state)
    output.sync(state)
    sites.attach(state)
    retainFiles(new Set([state.preview, state.live].flatMap((slot) => (slot ? [slot.item.id] : []))))
    control?.webContents.send(Channels.state, state)
  })

  output.warmUp()
  helper.listen({
    windows: (windows) => {
      library.setWindows(windows)
      for (const slot of [store.state.preview, store.state.live]) {
        const hwnd = slot?.item.kind === 'window' && !slot.error ? hwndOf(slot.item.url) : null
        if (!slot || hwnd === null || windows.some((w) => w.hwnd === hwnd)) continue
        helper.isClosed(hwnd).then(
          (closed) => closed && store.update((s) => applyReport(s, { itemId: slot.item.id, error: APP_CLOSED })),
          (error: unknown) => console.error('Could not check a window', error)
        )
      }
    },
    slides: (status) => decks.receive(status),
    down: () => {
      mover.reset()
      decks.reset()
      store.update((s) => ({ ...s, windows: [], windowsError: 'Other apps can’t be listed or moved right now.' }))
    }
  })

  startSnapshots(
    () => {
      const { mode, live } = store.state
      if (mode !== 'live' || !live || !control || control.isMinimized()) return null
      // A moved app covers the wall instead of the output window. The control page captures it directly.
      if (live.item.kind === 'window' && live.settings.place === 'move') return null
      return live.item.kind === 'website' ? sites.contents(live.item.id) : (output.window?.webContents ?? null)
    },
    (dataUrl) => control?.webContents.send(Channels.snapshot, dataUrl)
  )
}

// Chromium stops drawing windows that others cover, and can be slow to resume. During a
// show the panel, previews and wall must stay current whatever is in front of them.
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')
registerScheme()

// Two copies would fight over the wall, so a second launch just focuses the first.
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (control?.isMinimized()) control.restore()
    control?.focus()
  })
  helper.start()
  app.whenReady().then(start).catch((error: unknown) => {
    console.error('WallControl failed to start', error)
    app.exit(1)
  })
}
