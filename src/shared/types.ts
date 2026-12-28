export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface DisplayInfo {
  id: number
  label: string
  /** Position and size in device-independent pixels. */
  bounds: Rect
  scaleFactor: number
  isPrimary: boolean
}

export type ContentKind = 'pattern' | 'image' | 'video' | 'pdf' | 'slides' | 'website' | 'window'

export interface ContentItem {
  id: string
  kind: ContentKind
  title: string
  /**
   * Where a page loads it from. A capture id for an app window or slide show. Empty for the
   * test pattern, and while PowerPoint is still opening a deck. Never a file path.
   */
  url: string
}

export type Fit = 'contain' | 'cover' | 'fill'

/** How an item is shown. Every kind carries all of them and uses the ones that apply. */
export interface Settings {
  paused: boolean
  loop: boolean
  /** 0 to 1 */
  volume: number
  fit: Fit
  /** 1-based PDF page */
  page: number
  /** Website zoom, where 1 is 100% */
  zoom: number
  /** Whether an app's window is shown as a live copy, or is itself moved to the wall. */
  place: 'mirror' | 'move'
  /** Whether a mirrored browser is cropped to its page, without tabs and address bar. */
  pageOnly: boolean
}

/** Another app's open window. */
export interface WindowInfo {
  hwnd: number
  title: string
  /** The app's name. Empty if Windows won't say. */
  app: string
  minimized: boolean
  /** A browser, or similar app, that others fully cover. It stops drawing until part of it shows. */
  covered: boolean
  /** Where a browser's page is within its window, as fractions of the window's size. */
  page: Rect | null
}

/** What an open window looks like, as image addresses. The icon stands in until there is a picture. */
export interface WindowPicture {
  hwnd: number
  picture: string | null
  icon: string | null
}

/** Where a PowerPoint show is. For the operator only, never sent to the wall. */
export interface SlidesInfo {
  slide: number
  count: number
  notes: string
  /** A picture of the next slide, or null on the last one. */
  nextImage: string | null
}

/** A queued item. Holds no file path, since pages never see those. */
export interface QueueEntry {
  id: string
  kind: Exclude<ContentKind, 'pattern'>
  title: string
  /** Kept from preparing it, and used each time it is loaded. */
  settings: Settings
  /** The file was not there, or the app not open, when last checked. */
  missing: boolean
}

export interface Slot {
  item: ContentItem
  /** The queue entry it was loaded from, if any. */
  entryId: string | null
  settings: Settings
  /** Known once a PDF has loaded. */
  pageCount: number | null
  /** The part of a mirrored browser window that holds the page. */
  page: Rect | null
  /** Known once PowerPoint has opened the deck. */
  slides: SlidesInfo | null
  error: string | null
}

/**
 * off: no output on the wall. live: content visible. black: covering the wall in black.
 * hidden: content kept ready, but the wall shows the Windows desktop.
 */
export type OutputMode = 'off' | 'live' | 'black' | 'hidden'

export interface AppState {
  displays: DisplayInfo[]
  /** The display chosen as the LED wall, or null when none is available or chosen. */
  wallId: number | null
  mode: OutputMode
  /** Being prepared. Only the operator sees it. */
  preview: Slot | null
  /** Loaded in the output window. */
  live: Slot | null
  queue: QueueEntry[]
  /** The queue entry most recently shown. Show Next continues after it. */
  lastShownId: string | null
  windows: WindowInfo[]
  /** Set while apps' windows can't be listed or moved. */
  windowsError: string | null
  /** Explains a change the user did not make, such as the wall being unplugged. */
  notice: string | null
}

export type Target = 'preview' | 'live'
export type SiteAction = 'reload' | 'back' | 'scroll-up' | 'scroll-down'

export type SlideAction = 'next' | 'previous' | 'first'

export interface PlaybackTime {
  itemId: string
  time: number
  duration: number
}

/** What a page tells the main process about an item it is rendering. */
export interface ItemReport {
  itemId: string
  pageCount?: number
  error?: string
  ended?: true
}

export type Unsubscribe = () => void

export interface ControlApi {
  getState(): Promise<AppState>
  onState(listener: (state: AppState) => void): Unsubscribe
  selectWall(displayId: number): Promise<void>

  /** Opens a file picker and adds the chosen files to the queue. */
  addFiles(): Promise<void>
  addSite(address: string): Promise<void>
  addWindow(hwnd: number): Promise<void>
  /** Small pictures of the open windows. Takes up to a second. */
  getPictures(): Promise<WindowPicture[]>
  removeEntry(entryId: string): Promise<void>
  moveEntry(entryId: string, toIndex: number): Promise<void>
  /** Loads a queued item into PREVIEW. */
  previewEntry(entryId: string): Promise<void>
  preparePattern(): Promise<void>
  clearPreview(): Promise<void>

  show(): Promise<void>
  showNext(): Promise<void>
  hide(): Promise<void>
  black(): Promise<void>
  restore(): Promise<void>
  stop(): Promise<void>

  setSettings(target: Target, patch: Partial<Settings>): Promise<void>
  seek(time: number): Promise<void>
  siteAction(target: Target, action: SiteAction): Promise<void>
  slideAction(target: Target, action: SlideAction): Promise<void>
  /** Where the previewed website should appear in the control window, or null for nowhere. */
  setSiteBounds(bounds: Rect | null): Promise<void>
  report(report: ItemReport): Promise<void>

  onPlaybackTime(listener: (time: PlaybackTime) => void): Unsubscribe
  /** A small picture of the wall about once a second while live. */
  onSnapshot(listener: (dataUrl: string) => void): Unsubscribe
}

export interface OutputState {
  mode: OutputMode
  slot: Slot | null
  /** What is in PREVIEW. Loaded out of sight, so SHOW doesn't have to wait for it. */
  next: Slot | null
}

export interface OutputApi {
  getState(): Promise<OutputState>
  onState(listener: (state: OutputState) => void): Unsubscribe
  onSeek(listener: (time: number) => void): Unsubscribe
  report(report: ItemReport): Promise<void>
  reportTime(time: PlaybackTime): Promise<void>
}
