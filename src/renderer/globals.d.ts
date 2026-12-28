import type { ControlApi, OutputApi } from '../shared/types'

declare global {
  interface Window {
    wallControl: ControlApi
    wallOutput: OutputApi
  }
}
