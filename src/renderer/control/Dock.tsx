import { type ReactNode, useState } from 'react'
import type { AppState, DisplayInfo } from '../../shared/types'
import { OpenApps } from './OpenApps'
import { Button, focusRing, inputStyle } from './ui'

export type DockTab = 'apps' | 'files' | 'website' | 'displays'
type Run = (action: () => Promise<void>) => void

const TABS: { id: DockTab; label: string; hint: string }[] = [
  { id: 'apps', label: 'Open apps', hint: 'Click a window to add it to the queue. Point at one to see it live.' },
  { id: 'files', label: 'Files', hint: '' },
  { id: 'website', label: 'Website', hint: '' },
  { id: 'displays', label: 'Displays', hint: '' }
]

interface Props {
  state: AppState
  tab: DockTab
  onTab: (tab: DockTab) => void
  run: Run
}

/** Everything that can be added, and the display settings, one group at a time. */
export function Dock({ state, tab, onTab, run }: Props) {
  return (
    <section aria-label="Sources" className="flex min-h-0 flex-col gap-2 rounded-2xl border border-line bg-panel p-3">
      <div className="flex items-center gap-1">
        {TABS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-pressed={tab === id}
            onClick={() => onTab(id)}
            className={`shrink-0 cursor-pointer rounded-lg border px-3 py-1.5 text-sm font-medium transition ${focusRing} ${
              tab === id ? 'border-line bg-raised' : 'border-transparent text-dim hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
        <p className="ml-auto truncate pl-4 text-sm text-dim">{TABS.find((t) => t.id === tab)?.hint}</p>
      </div>
      <div className="min-h-0 flex-1">
        {tab === 'apps' && <OpenApps windows={state.windows} error={state.windowsError} run={run} />}
        {tab === 'files' && (
          <Centered text="Videos, images, PDFs and PowerPoint presentations. They join the queue, and nothing shows on the LED wall yet.">
            <Button variant="primary" onClick={() => run(window.wallControl.addFiles)}>Add files…</Button>
          </Centered>
        )}
        {tab === 'website' && <AddSite run={run} />}
        {tab === 'displays' && <Displays state={state} run={run} />}
      </div>
    </section>
  )
}

function Centered({ text, children }: { text: string; children: ReactNode }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-line p-3 text-center">
      {children}
      <p className="text-sm text-dim">{text}</p>
    </div>
  )
}

function AddSite({ run }: { run: Run }) {
  const [address, setAddress] = useState('')
  return (
    <Centered text="The page joins the queue. You can scroll and click it in PREVIEW before showing it.">
      <form
        className="flex w-full max-w-xl gap-2"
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
          className={`min-w-0 flex-1 ${inputStyle}`}
        />
        <Button variant="primary" type="submit" disabled={!address.trim()}>Add website</Button>
      </form>
    </Centered>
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
