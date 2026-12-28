import { screen } from 'electron'
import type { DisplayInfo } from '../shared/types'

export function readDisplays(): DisplayInfo[] {
  const primaryId = screen.getPrimaryDisplay().id
  return screen.getAllDisplays().map((d, i) => ({
    id: d.id,
    label: d.label || `Display ${i + 1}`,
    bounds: { ...d.bounds },
    scaleFactor: d.scaleFactor,
    isPrimary: d.id === primaryId
  }))
}

export function watchDisplays(onChange: (displays: DisplayInfo[]) => void): void {
  const emit = (): void => onChange(readDisplays())
  screen.on('display-added', emit)
  screen.on('display-removed', emit)
  screen.on('display-metrics-changed', emit)
}
