import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { Channels } from '../shared/channels'
import type { OutputApi, OutputMode } from '../shared/types'

const api: OutputApi = {
  getMode: () => ipcRenderer.invoke(Channels.getMode),
  onMode: (listener) => {
    const handler = (_event: IpcRendererEvent, mode: OutputMode): void => listener(mode)
    ipcRenderer.on(Channels.mode, handler)
    return () => ipcRenderer.removeListener(Channels.mode, handler)
  }
}

contextBridge.exposeInMainWorld('wallOutput', api)
