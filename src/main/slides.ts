import type { AppState, Rect, SlideAction } from '../shared/types'
import type { Size, SlideStatus } from './window-helper'

interface PowerPoint {
  openShow(show: string, path: string, size: Size): Promise<number>
  resizeShow(show: string, size: Size): Promise<void>
  controlShow(show: string, action: SlideAction | 'run' | 'pause'): Promise<void>
  closeShow(show: string): Promise<void>
}

interface Events {
  opened(itemId: string, hwnd: number): void
  changed(itemId: string, status: SlideStatus): void
  failed(itemId: string, message: string): void
}

interface Deck {
  size: Size
  ready: boolean
  running: boolean
}

/** Used until a wall is connected. */
const DEFAULT_SIZE: Size = { width: 1920, height: 1080 }

/** Closing a window that is still being captured can stop Windows from capturing anything else. */
const CLOSE_DELAY_MS = 500

const log = (error: unknown): void => console.error('PowerPoint', error)

/** Keeps one PowerPoint show open per loaded deck. Only what is live on the wall may advance by itself. */
export class SlideDecks {
  private readonly decks = new Map<string, Deck>()

  constructor(
    private readonly powerPoint: PowerPoint,
    private readonly pathOf: (itemId: string) => string | undefined,
    private readonly toScreen: (bounds: Rect) => Rect,
    private readonly events: Events
  ) {}

  sync(state: AppState): void {
    const loaded = [state.preview, state.live].flatMap((slot) => (slot?.item.kind === 'slides' && !slot.error ? [slot.item.id] : []))
    for (const itemId of this.decks.keys()) {
      if (loaded.includes(itemId)) continue
      this.decks.delete(itemId)
      // The pages stop capturing it as soon as they get this state.
      setTimeout(() => this.powerPoint.closeShow(itemId).catch(log), CLOSE_DELAY_MS)
    }

    const wall = state.displays.find((d) => d.id === state.wallId)
    const { width, height } = wall ? this.toScreen(wall.bounds) : DEFAULT_SIZE
    for (const itemId of loaded) {
      const deck = this.decks.get(itemId)
      if (!deck) {
        this.open(itemId, { width, height })
        continue
      }
      if (!deck.ready) continue
      if (deck.size.width !== width || deck.size.height !== height) {
        deck.size = { width, height }
        this.powerPoint.resizeShow(itemId, deck.size).catch(log)
      }
      const running = state.mode === 'live' && state.live?.item.id === itemId
      if (deck.running !== running) {
        deck.running = running
        this.powerPoint.controlShow(itemId, running ? 'run' : 'pause').catch(log)
      }
    }
  }

  async act(itemId: string, action: SlideAction): Promise<void> {
    if (this.decks.get(itemId)?.ready) await this.powerPoint.controlShow(itemId, action)
  }

  receive(status: SlideStatus): void {
    if (!this.decks.has(status.show)) return
    if (!status.closed) {
      this.events.changed(status.show, status)
      return
    }
    this.decks.delete(status.show)
    this.events.failed(status.show, 'PowerPoint closed this presentation. Click its card to open it again.')
  }

  /** The helper stopped, and closed every show with it. */
  reset(): void {
    const lost = [...this.decks.keys()]
    this.decks.clear()
    for (const itemId of lost) this.events.failed(itemId, 'PowerPoint control stopped. Click its card to open it again.')
  }

  private open(itemId: string, size: Size): void {
    const deck: Deck = { size, ready: false, running: false }
    this.decks.set(itemId, deck)
    this.powerPoint.openShow(itemId, this.pathOf(itemId) ?? '', size).then(
      (hwnd) => {
        // Otherwise it was replaced while opening, and has already been told to close.
        if (this.decks.get(itemId) !== deck) return
        deck.ready = true
        this.events.opened(itemId, hwnd)
      },
      (error: unknown) => {
        if (this.decks.get(itemId) !== deck) return
        this.events.failed(itemId, error instanceof Error ? error.message : String(error))
      }
    )
  }
}
