import { type BrowserWindow, ipcMain, type IpcMainInvokeEvent } from 'electron'
import { Channels } from '../shared/channels'
import * as transitions from './state'
import type { Store } from './store'

type GetWindow = () => BrowserWindow | null

/** Accept calls only from the top frame of the window the channel belongs to. */
function assertSender(event: IpcMainInvokeEvent, getWindow: GetWindow): void {
  const win = getWindow()
  if (!win || win.isDestroyed() || event.senderFrame !== win.webContents.mainFrame) {
    throw new Error('Rejected IPC call from an unexpected sender.')
  }
}

export function registerIpc(store: Store, control: GetWindow, output: GetWindow): void {
  const handle = (channel: string, from: GetWindow, run: (arg: unknown) => unknown): void => {
    ipcMain.handle(channel, (event, arg: unknown) => {
      assertSender(event, from)
      return run(arg)
    })
  }

  handle(Channels.getState, control, () => store.state)
  handle(Channels.selectWall, control, (id) => {
    if (typeof id !== 'number' || !Number.isFinite(id)) throw new Error('Invalid display id.')
    store.update((s) => transitions.selectWall(s, id))
  })
  handle(Channels.openOutput, control, () => store.update(transitions.openOutput))
  handle(Channels.closeOutput, control, () => store.update(transitions.closeOutput))
  handle(Channels.black, control, () => store.update(transitions.black))
  handle(Channels.restore, control, () => store.update(transitions.restore))
  handle(Channels.getMode, output, () => store.state.mode)
}
