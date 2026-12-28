import { useEffect, useState } from 'react'
import type { AppState, DisplayInfo, OutputMode } from '../../shared/types'

const STATUS: Record<OutputMode, { label: string; detail: string; style: string }> = {
  closed: { label: 'OFF', detail: 'Nothing is on the LED wall.', style: 'bg-neutral-700 text-neutral-100' },
  live: { label: 'LIVE', detail: 'The test pattern is on the LED wall.', style: 'bg-red-600 text-white' },
  black: { label: 'BLACK', detail: 'The LED wall is black. Restore brings the content back.', style: 'bg-white text-black' }
}

export function ControlPanel() {
  const [state, setState] = useState<AppState | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let pushed = false
    const unsubscribe = window.wallControl.onState((next) => {
      pushed = true
      setState(next)
    })
    window.wallControl.getState().then((next) => !pushed && setState(next), report)
    return unsubscribe
  }, [])

  function report(reason: unknown) {
    console.error(reason)
    setError('That did not work. Check the display connection and try again.')
  }

  function run(action: () => Promise<void>) {
    setError(null)
    action().catch(report)
  }

  if (!state) return <p className="p-8 text-neutral-400">{error ?? 'Loading displays…'}</p>

  const { displays, wallId, mode, notice } = state
  const status = STATUS[mode]
  const isOpen = mode !== 'closed'
  const external = displays.filter((d) => !d.isPrimary)
  const api = window.wallControl
  const message = error ?? notice

  return (
    <main className="mx-auto max-w-5xl space-y-8 p-8">
      <header className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">WallControl</h1>
        <div className="flex items-center gap-3" role="status">
          <span className="text-sm text-neutral-300">{status.detail}</span>
          <span className={`rounded px-3 py-1 text-sm font-bold ${status.style}`}>{status.label}</span>
        </div>
      </header>

      {message && (
        <p role="alert" className="rounded border border-amber-500 bg-amber-950 px-4 py-3 text-amber-100">
          {message}
        </p>
      )}

      <section aria-labelledby="output-heading" className="space-y-3">
        <h2 id="output-heading" className="text-lg font-medium">Output</h2>
        <div className="flex flex-wrap gap-3">
          {isOpen ? (
            <Button onClick={() => run(api.closeOutput)}>Close Output</Button>
          ) : (
            <Button primary disabled={wallId === null} onClick={() => run(api.openOutput)}>Open Output</Button>
          )}
          {mode === 'black' ? (
            <Button primary onClick={() => run(api.restore)}>Restore</Button>
          ) : (
            <Button disabled={!isOpen} onClick={() => run(api.black)}>Black Screen</Button>
          )}
        </div>
      </section>

      <section aria-labelledby="displays-heading" className="space-y-3">
        <h2 id="displays-heading" className="text-lg font-medium">Displays</h2>
        <p className="text-sm text-neutral-400">
          {external.length === 0
            ? 'No second display found. Connect the LED wall, then press Win+P and choose Extend.'
            : isOpen
              ? 'Close the output to use a different display.'
              : 'Choose the display that is your LED wall.'}
        </p>
        <ul className="grid gap-3 sm:grid-cols-2">
          {displays.map((d) => (
            <li key={d.id}>
              <DisplayCard
                display={d}
                selected={d.id === wallId}
                disabled={d.isPrimary || isOpen}
                onSelect={() => run(() => api.selectWall(d.id))}
              />
            </li>
          ))}
        </ul>
      </section>
    </main>
  )
}

function DisplayCard(props: { display: DisplayInfo; selected: boolean; disabled: boolean; onSelect: () => void }) {
  const { display: d, selected, disabled, onSelect } = props
  const width = Math.round(d.bounds.width * d.scaleFactor)
  const height = Math.round(d.bounds.height * d.scaleFactor)
  const role = d.isPrimary ? 'Control display' : selected ? 'LED wall' : 'Available'

  return (
    <button
      type="button"
      aria-pressed={selected}
      disabled={disabled}
      onClick={onSelect}
      className={`w-full rounded border p-4 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 ${
        selected ? 'border-sky-400 bg-sky-950' : 'border-neutral-700 bg-neutral-900'
      } ${disabled ? '' : 'cursor-pointer hover:border-sky-400'}`}
    >
      <span className="flex items-baseline justify-between gap-3">
        <span className="font-medium">{d.label}</span>
        <span className="shrink-0 text-sm text-neutral-300">{role}</span>
      </span>
      <span className="mt-1 block text-sm text-neutral-400">
        {width} × {height}, {Math.round(d.scaleFactor * 100)}% scale
      </span>
    </button>
  )
}

function Button(props: { primary?: boolean; disabled?: boolean; onClick: () => void; children: string }) {
  const { primary, disabled, onClick, children } = props
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`min-w-36 cursor-pointer rounded px-5 py-3 font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 disabled:cursor-not-allowed disabled:opacity-40 ${
        primary ? 'bg-sky-600 text-white enabled:hover:bg-sky-500' : 'bg-neutral-800 enabled:hover:bg-neutral-700'
      }`}
    >
      {children}
    </button>
  )
}
