import { contextBridge, ipcRenderer } from 'electron'
import { Channels } from '../shared/channels'
import type { AppState, ControlApi, PlaybackTime } from '../shared/types'
import { subscribe } from './subscribe'

const invoke = ipcRenderer.invoke.bind(ipcRenderer)

const api: ControlApi = {
  getState: () => invoke(Channels.getState),
  onState: subscribe<AppState>(Channels.state),
  selectWall: (displayId) => invoke(Channels.selectWall, displayId),

  prepareFile: () => invoke(Channels.prepareFile),
  prepareSite: (address) => invoke(Channels.prepareSite, address),
  preparePattern: () => invoke(Channels.preparePattern),
  clearPreview: () => invoke(Channels.clearPreview),

  show: () => invoke(Channels.show),
  hide: () => invoke(Channels.hide),
  black: () => invoke(Channels.black),
  restore: () => invoke(Channels.restore),
  stop: () => invoke(Channels.stop),

  setSettings: (target, patch) => invoke(Channels.setSettings, target, patch),
  seek: (time) => invoke(Channels.seek, time),
  siteAction: (target, action) => invoke(Channels.siteAction, target, action),
  setSiteBounds: (bounds) => invoke(Channels.setSiteBounds, bounds),
  report: (report) => invoke(Channels.controlReport, report),

  onPlaybackTime: subscribe<PlaybackTime>(Channels.playbackTime),
  onSnapshot: subscribe<string>(Channels.snapshot)
}

contextBridge.exposeInMainWorld('wallControl', api)
