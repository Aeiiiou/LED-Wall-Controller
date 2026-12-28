import { useState } from 'react'
import type { AppState, DisplayInfo } from '../../shared/types'
import { CardRow } from './CardRow'
import { Button, focusRing, inputStyle } from './ui'

type Run = (action: () => Promise<void>) => void

interface Props {
  state: AppState
  choosingWall: boolean
  onChooseWall: (open: boolean) => void
  run: Run
}

/** The row of things to show, or the display settings in its place. */
export function Dock({ state, choosingWall, onChooseWall, run }: Props) {
  return (
    <section aria-label="Sources" className="flex min-h-0 flex-col gap-2 rounded-2xl border border-line bg-panel p-3">
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1 truncate px-1 text-sm text-dim">
          {choosingWall ? 'Displays' : 'Click a card to prepare it in PREVIEW. The LED wall won’t change until you press Show.'}
        </p>
        <Button variant="primary" onClick={() => run(window.wallControl.addFiles)}>Add files…</Button>
        <AddSite run={run} />
        <Button pressed={choosingWall} onClick={() => onChooseWall(!choosingWall)}>Displays</Button>
      </div>
      <div className="min-h-0 flex-1">{choosingWall ? <Displays state={state} run={run} /> : <CardRow state={state} run={run} />}</div>
    </section>
  )
}

function AddSite({ run }: { run: Run }) {
  const [address, setAddress] = useState('')
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        run(async () => {
          await window.wallControl.addSite(address)
          setAddress('')
        })
      }}
    >
      <input
        type="text"
        inputMode="url"
        aria-label="Website address"
        placeholder="https://example.com"
        value={address}
        onChange={(e) => setAddress(e.target.value)}
        className={`w-52 ${inputStyle}`}
      />
      <Button type="submit" disabled={!address.trim()}>Add website</Button>
    </form>
  )
}

function Displays({ state: { displays, wallId, mode }, run }: { state: AppState; run: Run }) {
  const locked = mode === 'live' || mode === 'black'
  const text = !displays.some((d) => !d.isPrimary)
    ? 'No second display found. Connect the LED wall, then press Win+P and choose Extend.'
    : locked
      ? 'Hide or stop the output to use a different display.'
      : 'Choose the display that is your LED wall.'
  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto p-1">
      <div className="flex items-center gap-3">
        <p className="text-sm text-dim">{text}</p>
        <div className="ml-auto shrink-0"><Button onClick={() => run(window.wallControl.preparePattern)}>Test pattern</Button></div>
      </div>
      <ul className="grid grid-cols-2 gap-3 xl:grid-cols-3">
        {displays.map((d) => (
          <li key={d.id}>
            <DisplayCard
              display={d}
              selected={d.id === wallId}
              disabled={d.isPrimary || locked}
              onSelect={() => run(() => window.wallControl.selectWall(d.id))}
            />
          </li>
        ))}
      </ul>
    </div>
  )
}

export const pixels = ({ bounds, scaleFactor }: DisplayInfo): string =>
  `${Math.round(bounds.width * scaleFactor)} × ${Math.round(bounds.height * scaleFactor)}`

function DisplayCard(props: { display: DisplayInfo; selected: boolean; disabled: boolean; onSelect: () => void }) {
  const { display: d, selected, disabled, onSelect } = props
  const role = d.isPrimary ? 'Control display' : selected ? 'LED wall' : 'Available'
  return (
    <button
      type="button"
      aria-pressed={selected}
      disabled={disabled}
      onClick={onSelect}
      className={`w-full rounded-xl border p-3 text-left transition ${focusRing} ${selected ? 'border-accent bg-accent/15' : 'border-line bg-raised'} ${
        disabled ? '' : 'cursor-pointer hover:border-accent'
      }`}
    >
      <span className="flex items-baseline justify-between gap-3">
        <span className="truncate font-medium">{d.label}</span>
        <span className="shrink-0 text-sm">{role}</span>
      </span>
      <span className="mt-1 block text-sm text-dim">{pixels(d)}, {Math.round(d.scaleFactor * 100)}% scale</span>
    </button>
  )
}
