import type { WindowInfo } from '../../shared/types'
import { Button } from './ui'

interface Props {
  windows: WindowInfo[]
  error: string | null
  run: (action: () => Promise<void>) => void
}

export function OpenApps({ windows, error, run }: Props) {
  return (
    <section aria-label="Open apps" className="space-y-3">
      <h2 className="font-medium">Open apps</h2>
      <p className="text-sm text-neutral-400">
        {error ?? (windows.length ? 'Add an app’s window to the queue, then mirror or move it to the LED wall.' : 'No other apps are open.')}
      </p>
      <ul className="grid max-h-56 grid-cols-2 gap-2 overflow-y-auto">
        {windows.map((w) => (
          <li key={w.hwnd} className="flex items-center gap-2 rounded border border-neutral-700 bg-neutral-900 p-2">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm" title={w.title}>{w.title}</p>
              <p className="truncate text-sm text-neutral-400">{[w.app, w.minimized && 'minimized'].filter(Boolean).join(', ')}</p>
            </div>
            <Button label={`Add ${w.title}`} onClick={() => run(() => window.wallControl.addWindow(w.hwnd))}>Add</Button>
          </li>
        ))}
      </ul>
    </section>
  )
}
