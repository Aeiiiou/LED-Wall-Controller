import { ipcRenderer, type IpcRendererEvent } from 'electron'
import type { Unsubscribe } from '../shared/types'

/** Passes on the payload only, so pages never touch the IPC event object. */
export const subscribe =
  <T>(channel: string) =>
  (listener: (payload: T) => void): Unsubscribe => {
    const handler = (_event: IpcRendererEvent, payload: T): void => listener(payload)
    ipcRenderer.on(channel, handler)
    return () => ipcRenderer.removeListener(channel, handler)
  }
