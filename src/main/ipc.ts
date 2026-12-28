import { randomUUID } from 'node:crypto'
import { type BrowserWindow, dialog, ipcMain, type IpcMainInvokeEvent } from 'electron'
import { Channels } from '../shared/channels'
import { fileExtensions } from './media'
import type { OutputController } from './output'
import type { Queue } from './queue'
import type { SiteViews } from './sites'
import * as transitions from './state'
import type { SlideDecks } from './slides'
import type { Store } from './store'
import type { Thumbnails } from './thumbnails'
import * as validate from './validate'

type GetWindow = () => BrowserWindow | null

interface Deps {
  store: Store
  queue: Queue
  output: OutputController
  sites: SiteViews
  decks: SlideDecks
  thumbnails: Thumbnails
  control: GetWindow
}

/** Accept calls only from the top frame of the window the channel belongs to. */
function assertSender(event: IpcMainInvokeEvent, getWindow: GetWindow): void {
  const win = getWindow()
  if (!win || win.isDestroyed() || event.senderFrame !== win.webContents.mainFrame) {
    throw new Error('Rejected IPC call from an unexpected sender.')
  }
}

export function registerIpc({ store, queue, output, sites, decks, thumbnails, control }: Deps): void {
  const handleFrom =
    (from: GetWindow) =>
    (channel: string, run: (...args: unknown[]) => unknown): void => {
      ipcMain.handle(channel, (event, ...args: unknown[]) => {
        assertSender(event, from)
        return run(...args)
      })
    }
  const fromControl = handleFrom(control)
  const fromOutput = handleFrom(() => output.window)

  fromControl(Channels.getState, () => store.state)
  fromControl(Channels.selectWall, (id) => {
    const wallId = validate.parseNumber(id)
    store.update((s) => transitions.selectWall(s, wallId))
  })

  fromControl(Channels.addFiles, async () => {
    const parent = control()
    if (!parent) return
    const { filePaths } = await dialog.showOpenDialog(parent, {
      title: 'Choose files to show',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Videos, images, PDFs and PowerPoint', extensions: fileExtensions }]
    })
    queue.addFiles(filePaths)
  })
  fromControl(Channels.addSite, (address) => queue.addSite(validate.parseAddress(address)))
  fromControl(Channels.addWindow, (hwnd) => queue.addWindow(validate.parseNumber(hwnd)))
  fromControl(Channels.getPictures, () => thumbnails.read())
  fromControl(Channels.removeEntry, (id) => {
    const entryId = validate.parseId(id)
    store.update((s) => transitions.removeEntry(s, entryId))
  })
  fromControl(Channels.moveEntry, (id, index) => {
    const entryId = validate.parseId(id)
    const toIndex = validate.parseNumber(index)
    store.update((s) => transitions.moveEntry(s, entryId, toIndex))
  })
  fromControl(Channels.previewEntry, (id) => queue.preview(validate.parseId(id)))
  fromControl(Channels.preparePattern, () => {
    const item = { id: randomUUID(), kind: 'pattern' as const, title: 'Test pattern', url: '' }
    store.update((s) => transitions.prepare(s, item))
  })
  fromControl(Channels.clearPreview, () => store.update(transitions.clearPreview))

  fromControl(Channels.show, () => queue.show())
  fromControl(Channels.showNext, () => queue.showNext())
  fromControl(Channels.hide, () => store.update(transitions.hide))
  fromControl(Channels.black, () => store.update(transitions.black))
  fromControl(Channels.restore, () => store.update(transitions.restore))
  fromControl(Channels.stop, () => store.update(transitions.stop))

  fromControl(Channels.setSettings, (target, patch) => {
    const slot = validate.parseTarget(target)
    const settings = validate.parseSettings(patch)
    store.update((s) => transitions.setSettings(s, slot, settings))
  })
  fromControl(Channels.seek, (time) => output.seek(Math.max(0, validate.parseNumber(time))))
  fromControl(Channels.siteAction, (target, action) => {
    const slot = store.state[validate.parseTarget(target)]
    if (slot) sites.act(slot.item.id, validate.parseSiteAction(action))
  })
  fromControl(Channels.slideAction, async (target, action) => {
    const slot = store.state[validate.parseTarget(target)]
    if (slot) await decks.act(slot.item.id, validate.parseSlideAction(action))
  })
  fromControl(Channels.setSiteBounds, (bounds) => {
    const rect = validate.parseRect(bounds)
    // The page measures in CSS pixels, which differ from window pixels if it is zoomed.
    const zoom = control()?.webContents.getZoomFactor() ?? 1
    const scaled = rect && {
      x: Math.round(rect.x * zoom),
      y: Math.round(rect.y * zoom),
      width: Math.round(rect.width * zoom),
      height: Math.round(rect.height * zoom)
    }
    sites.setPreviewBounds(scaled, store.state)
  })

  const applyReport = (report: unknown): void => {
    const parsed = validate.parseReport(report)
    store.update((s) => transitions.applyReport(s, parsed))
  }
  fromControl(Channels.controlReport, applyReport)
  fromOutput(Channels.outputReport, applyReport)
  fromOutput(Channels.getOutputState, () => output.outputState)
  fromOutput(Channels.reportTime, (time) => {
    control()?.webContents.send(Channels.playbackTime, validate.parseTime(time))
  })
}
