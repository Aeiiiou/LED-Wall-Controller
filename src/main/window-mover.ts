import type { AppState, Rect } from '../shared/types'
import { hwndOf } from '../shared/windows'
import { isOnWall } from './state'

interface Mover {
  move(hwnd: number, bounds: Rect): Promise<void>
  return(hwnd: number): Promise<void>
}

interface Placement {
  itemId: string
  hwnd: number
  bounds: Rect
}

/** The window that should be on the wall, if the live item is an app shown by moving it. */
function wantedPlacement(state: AppState): Placement | null {
  const { live, mode } = state
  const wall = state.displays.find((d) => d.id === state.wallId)
  if (live?.item.kind !== 'window' || live.settings.place !== 'move' || live.error || !wall || !isOnWall(mode)) return null
  const hwnd = hwndOf(live.item.url)
  return hwnd === null ? null : { itemId: live.item.id, hwnd, bounds: wall.bounds }
}

const same = (a: Placement | null, b: Placement | null): boolean => JSON.stringify(a) === JSON.stringify(b)

/**
 * Moves real app windows to the wall and back to match the state, one step at a time.
 * The output window covers the wall until a move has finished.
 */
export class WindowMover {
  private wanted: Placement | null = null
  private placed: Placement | null = null
  private work = Promise.resolve()

  constructor(
    private readonly windows: Mover,
    private readonly toScreen: (bounds: Rect) => Rect,
    private readonly events: { settled(): void; failed(itemId: string, message: string): void }
  ) {}

  /** Whether the wall should be uncovered because the live app itself is on it. */
  get isPlaced(): boolean {
    return this.wanted !== null && same(this.wanted, this.placed)
  }

  sync(state: AppState): void {
    const wanted = wantedPlacement(state)
    if (same(wanted, this.wanted)) return
    this.wanted = wanted
    this.work = this.work.then(() => this.apply())
  }

  /** The helper stopped, so it no longer knows where windows belong. */
  reset(): void {
    this.placed = null
  }

  private async apply(): Promise<void> {
    const target = this.wanted
    if (same(target, this.placed)) return
    const previous = this.placed
    this.placed = null
    if (previous && previous.hwnd !== target?.hwnd) {
      await this.windows.return(previous.hwnd).catch((error: unknown) => console.error('Could not return a window', error))
    }
    if (!target) return
    try {
      await this.windows.move(target.hwnd, this.toScreen(target.bounds))
      this.placed = target
      this.events.settled()
    } catch (error) {
      this.events.failed(target.itemId, error instanceof Error ? error.message : String(error))
    }
  }
}
