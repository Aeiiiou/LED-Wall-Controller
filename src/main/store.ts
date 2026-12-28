import type { AppState } from '../shared/types'
import { initialState } from './state'

type Listener = (state: AppState) => void

/** Single source of truth. Windows only ever render what this holds. */
export class Store {
  private current = initialState
  private listeners: Listener[] = []

  get state(): AppState {
    return this.current
  }

  update(transition: (state: AppState) => AppState): void {
    const next = transition(this.current)
    if (next === this.current) return
    this.current = next
    for (const listener of this.listeners) listener(next)
  }

  subscribe(listener: Listener): void {
    this.listeners.push(listener)
  }
}
