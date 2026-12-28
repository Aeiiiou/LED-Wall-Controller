import { join } from 'node:path'
import { app, type BrowserWindow, session } from 'electron'
import { Channels } from '../shared/channels'
import { readDisplays, watchDisplays } from './displays'
import { registerIpc } from './ipc'
import { handleScheme, registerScheme, retainFiles } from './media'
import { OutputController } from './output'
import { Queue } from './queue'
import { openSavedQueue } from './queue-db'
import { SiteViews } from './sites'
import { startSnapshots } from './snapshots'
import { applyDisplays, applyReport, clearError, outputLost, setTitle } from './state'
import { Store } from './store'
import { createControlWindow } from './windows'

let control: BrowserWindow | null = null

function start(): void {
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) =>
    callback(false)
  )
  handleScheme()

  const store = new Store()
  const output = new OutputController(() => store.update(outputLost))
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

  const { db, saved, notice } = openSavedQueue(join(app.getPath('userData'), 'wallcontrol.db'))
  const queue = new Queue(store, db, saved)
  if (notice) store.update((s) => ({ ...s, notice }))
  app.on('will-quit', () => {
    queue.flush()
    db?.close()
  })

  registerIpc({ store, queue, output, sites, control: () => control })

  control = createControlWindow()
  control.on('closed', () => {
    control = null
    app.quit()
  })

  store.subscribe((state) => {
    sites.release(state)
    output.sync(state)
    sites.attach(state)
    retainFiles(new Set([state.preview, state.live].flatMap((slot) => (slot ? [slot.item.id] : []))))
    control?.webContents.send(Channels.state, state)
  })

  startSnapshots(
    () => {
      const { mode, live } = store.state
      if (mode !== 'live' || !live || !control || control.isMinimized()) return null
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
  app.whenReady().then(start).catch((error: unknown) => {
    console.error('WallControl failed to start', error)
    app.exit(1)
  })
}
