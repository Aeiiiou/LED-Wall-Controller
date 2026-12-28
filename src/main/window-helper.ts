import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import type { Rect, SlideAction, WindowInfo } from '../shared/types'

const REPLY_TIMEOUT_MS = 5000
/** Starting PowerPoint and opening a large deck can be slow. */
const OPEN_TIMEOUT_MS = 60_000
const RESTART_DELAY_MS = 2000
const MAX_RESTARTS = 5

/** A window as the helper reports it. The program's path stays in the main process. */
export interface OpenWindow extends WindowInfo {
  exe: string
}

interface Reply {
  error: string | null
  closed?: boolean
  hwnd?: number
}

/** What the helper says about a slide show whenever it changes. */
export interface SlideStatus {
  show: string
  closed: boolean
  slide: number
  count: number
  notes: string
  /** Path of a picture of the next slide */
  nextImage: string | null
}

export interface Size {
  width: number
  height: number
}

type Message = { windows: OpenWindow[] } | { slides: SlideStatus } | ({ id: number } & Reply)

interface Events {
  windows(windows: OpenWindow[]): void
  slides(status: SlideStatus): void
  /** The helper stopped. Windows it had moved may still be on the wall. */
  down(): void
}

/**
 * Runs the C# program that finds and moves other apps' windows, and controls PowerPoint.
 *
 * Start it before the app is ready. Windows lets a new process inherit handles that are
 * open for another one being launched, and a helper started alongside a page's process
 * can hold that page's pipe open. The app then never learns that the page crashed.
 */
export class WindowHelper {
  private child: ChildProcessWithoutNullStreams | null = null
  private readonly waiting = new Map<number, (reply: Reply) => void>()
  private lastId = 0
  private restarts = 0
  private stopped = false
  private events: Events | null = null
  private latest: OpenWindow[] | null = null

  /** Reports to these from now on, starting with anything already known. */
  listen(events: Events): void {
    this.events = events
    if (this.latest) events.windows(this.latest)
    else if (!this.child) events.down()
  }

  start(): void {
    const path = join(import.meta.dirname, '../native/WallControl.Helper.exe')
    // Detached, so that if this app crashes the helper lives long enough to put windows back.
    const child = spawn(path, [String(process.pid)], { detached: true, windowsHide: true })
    this.child = child
    child.unref()
    child.stdin.on('error', () => {})
    child.stderr.on('data', (data: Buffer) => console.error('Window helper:', data.toString()))
    createInterface({ input: child.stdout }).on('line', (line) => this.receive(line))

    let ended = false
    const end = (reason: unknown): void => {
      if (ended) return
      ended = true
      this.child = null
      this.latest = null
      for (const reply of this.waiting.values()) reply({ error: 'Window control stopped working. Try again.' })
      this.waiting.clear()
      if (this.stopped) return
      console.error('Window helper stopped', reason)
      this.events?.down()
      if (this.restarts++ < MAX_RESTARTS) setTimeout(() => !this.stopped && this.start(), RESTART_DELAY_MS)
    }
    child.on('error', end)
    child.on('exit', end)
  }

  /** Closing its input tells the helper to put every window back and exit. */
  stop(): void {
    this.stopped = true
    this.child?.stdin.end()
  }

  /** Fills the display at these real-pixel bounds with the window. */
  async move(hwnd: number, bounds: Rect): Promise<void> {
    await this.call({ cmd: 'move', hwnd, ...bounds })
  }

  async return(hwnd: number): Promise<void> {
    await this.call({ cmd: 'return', hwnd })
  }

  async reveal(hwnd: number): Promise<void> {
    await this.call({ cmd: 'reveal', hwnd })
  }

  /** Whether the window is gone for good, rather than hidden or on another virtual desktop. */
  async isClosed(hwnd: number): Promise<boolean> {
    return (await this.call({ cmd: 'check', hwnd })).closed === true
  }

  /** Starts a slide show out of sight, paused, and returns its window. */
  async openShow(show: string, path: string, size: Size): Promise<number> {
    return (await this.call({ cmd: 'show-open', show, path, ...size }, OPEN_TIMEOUT_MS)).hwnd ?? 0
  }

  async resizeShow(show: string, size: Size): Promise<void> {
    await this.call({ cmd: 'show-resize', show, ...size })
  }

  async controlShow(show: string, action: SlideAction | 'run' | 'pause'): Promise<void> {
    await this.call({ cmd: 'show-control', show, action })
  }

  async closeShow(show: string): Promise<void> {
    await this.call({ cmd: 'show-close', show })
  }

  private call(request: { cmd: string; [field: string]: unknown }, timeout = REPLY_TIMEOUT_MS): Promise<Reply> {
    return new Promise((resolve, reject) => {
      if (!this.child) {
        reject(new Error('Window control is not running.'))
        return
      }
      const id = ++this.lastId
      const settle = (reply: Reply): void => {
        clearTimeout(timer)
        this.waiting.delete(id)
        if (reply.error) reject(new Error(reply.error))
        else resolve(reply)
      }
      const timer = setTimeout(() => settle({ error: 'This app is not responding.' }), timeout)
      this.waiting.set(id, settle)
      this.child.stdin.write(`${JSON.stringify({ id, ...request })}\n`)
    })
  }

  private receive(line: string): void {
    let message: Message
    try {
      message = JSON.parse(line) as Message
    } catch {
      console.error('Window helper sent something unreadable')
      return
    }
    if ('windows' in message) {
      this.latest = message.windows
      this.events?.windows(message.windows)
    } else if ('slides' in message) this.events?.slides(message.slides)
    else this.waiting.get(message.id)?.(message)
  }
}
