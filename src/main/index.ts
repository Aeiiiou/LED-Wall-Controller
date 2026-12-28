import { app, type BrowserWindow, session } from 'electron'
import { Channels } from '../shared/channels'
import { readDisplays, watchDisplays } from './displays'
import { registerIpc } from './ipc'
import { OutputController } from './output'
import { applyDisplays } from './state'
import { Store } from './store'
import { createControlWindow } from './windows'

let control: BrowserWindow | null = null

function start(): void {
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) =>
    callback(false)
  )

  const store = new Store()
  const output = new OutputController(() =>
    store.update((s) => ({
      ...s,
      mode: 'closed',
      notice: 'The output window closed unexpectedly. Open the output again to continue.'
    }))
  )

  store.update((s) => applyDisplays(s, readDisplays()))
  watchDisplays((displays) => store.update((s) => applyDisplays(s, displays)))
  registerIpc(store, () => control, () => output.window)

  control = createControlWindow()
  control.on('closed', () => {
    control = null
    app.quit()
  })

  store.subscribe((state) => {
    output.sync(state)
    control?.webContents.send(Channels.state, state)
  })
}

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
