import { contextBridge, ipcRenderer } from 'electron'
import { Channels } from '../shared/channels'
import type { OutputApi, OutputState } from '../shared/types'
import { subscribe } from './subscribe'

const api: OutputApi = {
  getState: () => ipcRenderer.invoke(Channels.getOutputState),
  onState: subscribe<OutputState>(Channels.outputState),
  onSeek: subscribe<number>(Channels.outputSeek),
  report: (report) => ipcRenderer.invoke(Channels.outputReport, report),
  reportTime: (time) => ipcRenderer.invoke(Channels.reportTime, time)
}

contextBridge.exposeInMainWorld('wallOutput', api)
