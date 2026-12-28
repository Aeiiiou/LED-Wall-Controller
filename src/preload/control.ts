import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { Channels } from '../shared/channels'
import type { AppState, ControlApi } from '../shared/types'

const api: ControlApi = {
  getState: () => ipcRenderer.invoke(Channels.getState),
  onState: (listener) => {
    const handler = (_event: IpcRendererEvent, state: AppState): void => listener(state)
    ipcRenderer.on(Channels.state, handler)
    return () => ipcRenderer.removeListener(Channels.state, handler)
  },
  selectWall: (displayId) => ipcRenderer.invoke(Channels.selectWall, displayId),
  openOutput: () => ipcRenderer.invoke(Channels.openOutput),
  closeOutput: () => ipcRenderer.invoke(Channels.closeOutput),
  black: () => ipcRenderer.invoke(Channels.black),
  restore: () => ipcRenderer.invoke(Channels.restore)
}

contextBridge.exposeInMainWorld('wallControl', api)
