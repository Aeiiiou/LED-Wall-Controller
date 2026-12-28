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

/** closed: no output on the wall. live: content visible. black: covering the wall in black. */
export type OutputMode = 'closed' | 'live' | 'black'

export interface AppState {
  displays: DisplayInfo[]
  /** The display chosen as the LED wall, or null when none is available or chosen. */
  wallId: number | null
  mode: OutputMode
  /** Explains a change the user did not make, such as the wall being unplugged. */
  notice: string | null
}

export type Unsubscribe = () => void

export interface ControlApi {
  getState(): Promise<AppState>
  onState(listener: (state: AppState) => void): Unsubscribe
  selectWall(displayId: number): Promise<void>
  openOutput(): Promise<void>
  closeOutput(): Promise<void>
  black(): Promise<void>
  restore(): Promise<void>
}

export interface OutputApi {
  getMode(): Promise<OutputMode>
  onMode(listener: (mode: OutputMode) => void): Unsubscribe
}
