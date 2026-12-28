import { type ReactNode, useEffect, useState } from 'react'
import { nextEntry } from '../../shared/queue'
import type { AppState, DisplayInfo, OutputMode, Slot } from '../../shared/types'
import { APP_CLOSED, hwndOf, isOpening } from '../../shared/windows'
import { WindowCapture } from '../content/WindowCapture'
import { OpenApps } from './OpenApps'
import { PreviewContent } from './PreviewPane'
import { QueueList } from './QueueList'
import { SettingsBar } from './SettingsBar'
import { Button, inputStyle } from './ui'

const STATUS: Record<OutputMode, { label: string; style: string; empty: string }> = {
  off: { label: 'OFF', style: 'bg-neutral-700 text-neutral-100', empty: 'Nothing is on the LED wall.' },
  live: { label: 'LIVE', style: 'bg-red-600 text-white', empty: '' },
  black: { label: 'BLACK', style: 'bg-white text-black', empty: 'The LED wall is black.' },
  hidden: { label: 'HIDDEN', style: 'bg-amber-400 text-black', empty: 'Hidden. The LED wall shows the desktop.' }
}

/** Electron puts its own wording in front of errors thrown by the main process. */
const readable = (error: unknown): string =>
  error instanceof Error ? error.message.replace(/^Error invoking remote method '.*?': (Error: )?/, '') : String(error)

export function ControlPanel() {
  const [state, setState] = useState<AppState | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let pushed = false
    const unsubscribe = window.wallControl.onState((next) => {
      pushed = true
      setState(next)
    })
    window.wallControl.getState().then((next) => !pushed && setState(next), (e: unknown) => setError(readable(e)))
    return unsubscribe
  }, [])

  function run(action: () => Promise<void>) {
    setError(null)
    action().catch((e: unknown) => {
      console.error(e)
      setError(readable(e))
    })
  }

  if (!state) return <p className="p-8 text-neutral-400">{error ?? 'Loading…'}</p>

  const { displays, wallId, mode, preview, live, notice } = state
  const api = window.wallControl
  const hasWall = wallId !== null
  const onWall = mode === 'live' || mode === 'black'
  const wall = displays.find((d) => d.id === wallId)?.bounds
  const ratio = wall ? wall.width / wall.height : 16 / 9
  const message = error ?? notice
  const next = nextEntry(state)
  const notReady = preview !== null && (preview.error !== null || isOpening(preview))

  return (
    <main className="mx-auto max-w-[120rem] space-y-5 p-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-xl font-semibold">WallControl</h1>
        <AddContent run={run} />
      </header>

      {/* Kept above everything that changes height, so these buttons never move under the pointer. */}
      <section aria-label="Output controls" className="flex flex-wrap gap-3">
        <Button size="large" variant="show" disabled={!preview || notReady || !hasWall} onClick={() => run(api.show)}>Show</Button>
        <Button size="large" variant="show" disabled={!next || !hasWall || (notReady && preview.entryId === next.id)} onClick={() => run(api.showNext)}>Show Next</Button>
        <Button size="large" disabled={!onWall} onClick={() => run(api.hide)}>Hide</Button>
        <Button size="large" disabled={!hasWall || mode === 'black'} onClick={() => run(api.black)}>Black Screen</Button>
        <Button
          size="large"
          variant={mode === 'black' || mode === 'hidden' ? 'primary' : 'normal'}
          disabled={!hasWall || (mode !== 'black' && mode !== 'hidden')}
          onClick={() => run(api.restore)}
        >
          Restore
        </Button>
        <Button size="large" disabled={mode === 'off'} onClick={() => run(api.stop)}>Stop</Button>
      </section>

      {message && (
        <p role="alert" className="rounded border border-amber-500 bg-amber-950 px-4 py-3 text-amber-100">
          {message}
        </p>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-5">
            <Pane
              name="Preview"
              badge={<Badge style="bg-emerald-700 text-white">PREVIEW</Badge>}
              slot={preview}
              ratio={ratio}
              frame="border-emerald-700"
              footer={preview && <><SettingsBar slot={preview} target="preview" run={run} /><FrozenNote slot={preview} state={state} /></>}
              action={preview && <Button onClick={() => run(api.clearPreview)}>Clear preview</Button>}
            >
              {preview ? <PreviewContent slot={preview} /> : <Empty>Add something, or pick an item from the queue, to prepare it here. The LED wall won’t change.</Empty>}
            </Pane>

            <Pane
              name="LED wall"
              badge={<Badge style={STATUS[mode].style}>{STATUS[mode].label}</Badge>}
              slot={live}
              ratio={ratio}
              frame={mode === 'live' ? 'border-red-600' : 'border-neutral-700'}
              footer={live && <><SettingsBar slot={live} target="live" run={run} /><FrozenNote slot={live} state={state} /></>}
            >
              {mode === 'live' && live ? <Monitor key={live.item.id} slot={live} /> : <Empty>{STATUS[mode].empty}</Empty>}
            </Pane>
          </div>

          <OpenApps windows={state.windows} error={state.windowsError} run={run} />
          <Displays displays={displays} wallId={wallId} locked={onWall} onSelect={(id) => run(() => api.selectWall(id))} />
        </div>
        <QueueList state={state} nextId={next?.id ?? null} run={run} />
      </div>
    </main>
  )
}

function AddContent({ run }: { run: (action: () => Promise<void>) => void }) {
  const [address, setAddress] = useState('')
  const api = window.wallControl
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="primary" onClick={() => run(api.addFiles)}>Add files…</Button>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          run(async () => {
            await api.addSite(address)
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
          className={`w-64 ${inputStyle}`}
        />
        <Button type="submit" disabled={!address.trim()}>Add website</Button>
      </form>
      <Button onClick={() => run(api.preparePattern)}>Test pattern</Button>
    </div>
  )
}

interface PaneProps {
  name: string
  badge: ReactNode
  slot: Slot | null
  ratio: number
  frame: string
  children: ReactNode
  footer: ReactNode
  action?: ReactNode
}

function Pane({ name, badge, slot, ratio, frame, children, footer, action }: PaneProps) {
  return (
    <section aria-label={name} className="min-w-0 space-y-3">
      <div className="flex h-9 items-center gap-3">
        {badge}
        <h2 className="min-w-0 truncate text-sm text-neutral-300" title={slot?.item.title}>{slot?.item.title ?? 'Empty'}</h2>
        <div className="ml-auto shrink-0">{action}</div>
      </div>
      {/* Same shape as the wall, so what fits here fits there. */}
      <div
        className={`mx-auto box-content overflow-hidden border-2 bg-black ${frame}`}
        style={{ aspectRatio: ratio, width: `min(100% - 4px, ${45 * ratio}vh)` }}
      >
        {slot?.error ? <Empty>{slot.error}</Empty> : children}
      </div>
      <div className="space-y-2">{footer}</div>
    </section>
  )
}

function Badge({ style, children }: { style: string; children: ReactNode }) {
  return <span role="status" className={`shrink-0 rounded px-3 py-1 text-sm font-bold ${style}`}>{children}</span>
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="flex h-full items-center justify-center p-6 text-center text-neutral-400">{children}</p>
}

function FrozenNote({ slot, state }: { slot: Slot; state: AppState }) {
  const hwnd = hwndOf(slot.item.url)
  const found = slot.item.kind === 'window' ? state.windows.find((w) => w.hwnd === hwnd) : undefined
  if (!found?.minimized && !found?.covered) return null
  return (
    <p className="text-sm text-amber-300">
      {found.minimized
        ? 'This app is minimized, so its picture is frozen. Open it from the taskbar.'
        : 'Another window completely covers this one, so its picture is frozen. Move that window until part of this one shows.'}
    </p>
  )
}

/** A real picture of the wall, refreshed about once a second. */
function Monitor({ slot: { item, settings } }: { slot: Slot }) {
  const [picture, setPicture] = useState<string | null>(null)
  useEffect(() => window.wallControl.onSnapshot(setPicture), [])
  if (item.kind === 'window' && settings.place === 'move') {
    const onClosed = () => void window.wallControl.report({ itemId: item.id, error: APP_CLOSED }).catch(console.error)
    return <WindowCapture sourceId={item.url} fit="contain" onClosed={onClosed} />
  }
  return picture ? (
    <img src={picture} alt={`${item.title}, as shown on the LED wall`} className="h-full w-full object-contain" />
  ) : (
    <Empty>Waiting for a picture of the LED wall…</Empty>
  )
}

interface DisplaysProps {
  displays: DisplayInfo[]
  wallId: number | null
  locked: boolean
  onSelect: (id: number) => void
}

function Displays({ displays, wallId, locked, onSelect }: DisplaysProps) {
  const hasExternal = displays.some((d) => !d.isPrimary)
  return (
    <section aria-labelledby="displays-heading" className="space-y-3">
      <h2 id="displays-heading" className="font-medium">Displays</h2>
      <p className="text-sm text-neutral-400">
        {!hasExternal
          ? 'No second display found. Connect the LED wall, then press Win+P and choose Extend.'
          : locked
            ? 'Hide or stop the output to use a different display.'
            : 'Choose the display that is your LED wall.'}
      </p>
      <ul className="grid grid-cols-2 gap-3 xl:grid-cols-3">
        {displays.map((d) => (
          <li key={d.id}>
            <DisplayCard display={d} selected={d.id === wallId} disabled={d.isPrimary || locked} onSelect={() => onSelect(d.id)} />
          </li>
        ))}
      </ul>
    </section>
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
      className={`w-full rounded border p-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 ${
        selected ? 'border-sky-400 bg-sky-950' : 'border-neutral-700 bg-neutral-900'
      } ${disabled ? '' : 'cursor-pointer hover:border-sky-400'}`}
    >
      <span className="flex items-baseline justify-between gap-3">
        <span className="truncate font-medium">{d.label}</span>
        <span className="shrink-0 text-sm text-neutral-300">{role}</span>
      </span>
      <span className="mt-1 block text-sm text-neutral-400">
        {width} × {height}, {Math.round(d.scaleFactor * 100)}% scale
      </span>
    </button>
  )
}
