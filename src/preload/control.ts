import { contextBridge, ipcRenderer } from 'electron'
import { Channels } from '../shared/channels'
import type { AppState, ControlApi, PlaybackTime } from '../shared/types'
import { subscribe } from './subscribe'

const invoke = ipcRenderer.invoke.bind(ipcRenderer)

const api: ControlApi = {
  getState: () => invoke(Channels.getState),
  onState: subscribe<AppState>(Channels.state),
  selectWall: (displayId) => invoke(Channels.selectWall, displayId),

  addFiles: () => invoke(Channels.addFiles),
  addSite: (address) => invoke(Channels.addSite, address),
  addWindow: (hwnd) => invoke(Channels.addWindow, hwnd),
  getPictures: () => invoke(Channels.getPictures),
  removeEntry: (entryId) => invoke(Channels.removeEntry, entryId),
  moveEntry: (entryId, toIndex) => invoke(Channels.moveEntry, entryId, toIndex),
  previewEntry: (entryId) => invoke(Channels.previewEntry, entryId),
  preparePattern: () => invoke(Channels.preparePattern),
  clearPreview: () => invoke(Channels.clearPreview),

  show: () => invoke(Channels.show),
  showNext: () => invoke(Channels.showNext),
  hide: () => invoke(Channels.hide),
  black: () => invoke(Channels.black),
  restore: () => invoke(Channels.restore),
  stop: () => invoke(Channels.stop),

  setSettings: (target, patch) => invoke(Channels.setSettings, target, patch),
  seek: (time) => invoke(Channels.seek, time),
  siteAction: (target, action) => invoke(Channels.siteAction, target, action),
  slideAction: (target, action) => invoke(Channels.slideAction, target, action),
  setSiteBounds: (bounds) => invoke(Channels.setSiteBounds, bounds),
  report: (report) => invoke(Channels.controlReport, report),

  onPlaybackTime: subscribe<PlaybackTime>(Channels.playbackTime),
  onSnapshot: subscribe<string>(Channels.snapshot)
}

contextBridge.exposeInMainWorld('wallControl', api)
