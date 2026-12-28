import { type ReactNode, useEffect, useState } from 'react'
import type { AppState, DisplayInfo, OutputMode, Slot } from '../../shared/types'
import { APP_CLOSED, hwndOf, isOpening } from '../../shared/windows'
import { WindowCapture } from '../content/WindowCapture'
import { Dock, type DockView, pixels } from './Dock'
import { PreviewContent } from './PreviewPane'
import { SettingsBar } from './SettingsBar'
import { Button, focusRing } from './ui'

const STATUS: Record<OutputMode, { label: string; style: string; empty: string }> = {
  off: { label: 'OFF', style: 'bg-raised text-dim', empty: 'Nothing is on the LED wall.' },
  live: { label: 'LIVE', style: 'bg-live text-white', empty: '' },
  black: { label: 'BLACK', style: 'bg-white text-black', empty: 'The LED wall is black.' },
  hidden: { label: 'HIDDEN', style: 'bg-amber-400 text-black', empty: 'Hidden. The LED wall shows the desktop.' }
}

/** Electron puts its own wording in front of errors thrown by the main process. */
const readable = (error: unknown): string =>
  error instanceof Error ? error.message.replace(/^Error invoking remote method '.*?': (Error: )?/, '') : String(error)

export function ControlPanel() {
  const [state, setState] = useState<AppState | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [view, setView] = useState<DockView>('cards')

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

  if (!state) return <p className="p-8 text-dim">{error ?? 'Loading…'}</p>

  const { displays, wallId, mode, preview, live, notice } = state
  const api = window.wallControl
  const hasWall = wallId !== null
  const onWall = mode === 'live' || mode === 'black'
  const wall = displays.find((d) => d.id === wallId)?.bounds
  const ratio = wall ? wall.width / wall.height : 16 / 9
  const message = error ?? notice
  const notReady = preview !== null && (preview.error !== null || isOpening(preview))

  return (
    // Fits the window, so nothing scrolls away and the main buttons never move under the pointer.
    <main className="grid h-screen grid-cols-1 grid-rows-[3.25rem_minmax(0,1fr)_clamp(13rem,30vh,20rem)] gap-3 px-4 pb-4">
      <header className="flex min-w-0 items-center gap-4">
        <h1 className="text-lg font-semibold">WallControl</h1>
        <WallChip displays={displays} wallId={wallId} onClick={() => setView('displays')} />
        <div className="min-w-0 flex-1">
          {message && (
            <p role="alert" title={message} className="line-clamp-2 w-fit animate-rise rounded-lg border border-amber-500/60 bg-amber-950 px-3 py-1 text-sm leading-snug text-amber-100">
              {message}
            </p>
          )}
        </div>
        <span role="status" className={`shrink-0 rounded-full px-5 py-1.5 text-sm font-bold transition-colors duration-300 ${STATUS[mode].style}`}>{STATUS[mode].label}</span>
      </header>

      <div className="grid min-h-0 grid-cols-[minmax(0,1fr)_8rem_minmax(0,1fr)] grid-rows-[minmax(0,1fr)_auto] gap-3">
        <Pane
          name="Preview"
          tag="PREVIEW"
          tagStyle="bg-preview text-black"
          slot={preview}
          ratio={ratio}
          frame="outline-preview/50"
          note={preview && <FrozenNote slot={preview} state={state} />}
          footer={preview && <SettingsBar slot={preview} target="preview" run={run} />}
          action={preview && <Button label="Clear preview" onClick={() => run(api.clearPreview)}>Clear</Button>}
        >
          {/* Only fades: a website is placed where this is, so it must not move. */}
          {preview ? <div key={preview.item.id} className="h-full animate-appear"><PreviewContent slot={preview} /></div> : <Empty>Click a card below to prepare it here. The LED wall won’t change.</Empty>}
        </Pane>

        <div className="flex flex-col justify-center">
          <Button size="huge" variant="show" disabled={!preview || notReady || !hasWall} onClick={() => run(api.show)}>Show</Button>
        </div>

        <Pane
          name="LED wall"
          tag="LED WALL"
          tagStyle={mode === 'live' ? 'bg-live text-white' : 'bg-slate-600 text-white'}
          slot={live}
          ratio={ratio}
          frame={mode === 'live' ? 'outline-live shadow-[0_0_2.25rem] shadow-live/35' : 'outline-line'}
          note={live && <FrozenNote slot={live} state={state} />}
          footer={live && <SettingsBar slot={live} target="live" run={run} />}
          glow={mode === 'live' ? live?.item.id : null}
        >
          {mode === 'live' && live ? <Monitor key={live.item.id} slot={live} /> : <Empty>{STATUS[mode].empty}</Empty>}
        </Pane>

        <section aria-label="Output controls" className="col-span-3 flex justify-center gap-3">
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
      </div>

      <Dock state={state} view={view} onView={setView} run={run} />
    </main>
  )
}

function WallChip({ displays, wallId, onClick }: { displays: DisplayInfo[]; wallId: number | null; onClick: () => void }) {
  const wall = displays.find((d) => d.id === wallId)
  const text = wall ? `LED wall connected, ${pixels(wall)}` : displays.some((d) => !d.isPrimary) ? 'Choose your LED wall' : 'No LED wall connected'
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex shrink-0 cursor-pointer items-center gap-2 rounded-full border border-line px-3 py-1 text-sm text-slate-300 transition hover:border-slate-500 ${focusRing}`}
    >
      <span className={`h-2 w-2 rounded-full ${wall ? 'bg-preview' : 'bg-amber-400'}`} />
      {text}
    </button>
  )
}

interface PaneProps {
  name: string
  tag: string
  tagStyle: string
  slot: Slot | null
  ratio: number
  frame: string
  children: ReactNode
  /** Laid over the picture, so it takes no room from it. */
  note: ReactNode
  footer: ReactNode
  /** Glows briefly each time this becomes a different item. */
  glow?: string | null
  action?: ReactNode
}

function Pane({ name, tag, tagStyle, slot, ratio, frame, children, note, footer, glow, action }: PaneProps) {
  return (
    <section aria-label={name} className="flex min-h-0 min-w-0 flex-col gap-3 rounded-2xl border border-line bg-panel p-3">
      <div className="flex h-8 shrink-0 items-center gap-3">
        <span className={`shrink-0 rounded-md px-2.5 py-1 text-xs font-bold ${tagStyle}`}>{tag}</span>
        <h2 className="min-w-0 truncate text-sm" title={slot?.item.title}>{slot?.item.title ?? 'Empty'}</h2>
        <div className="ml-auto shrink-0">{action}</div>
      </div>
      {/* The same shape as the wall, as large as fits, so what fits here fits there. */}
      <div data-screen className="flex [container-type:size] min-h-0 flex-1 items-center justify-center p-0.5">
        <div
          className={`relative overflow-hidden rounded-md bg-black outline-2 transition-shadow duration-300 ${frame}`}
          style={{ aspectRatio: ratio, width: `min(100cqw, ${100 * ratio}cqh)` }}
        >
          {slot?.error ? <Empty>{slot.error}</Empty> : children}
          {note}
          {/* Its key must differ from the picture's, which is keyed by the same item. */}
          {glow && <div key={`glow-${glow}`} className="pointer-events-none absolute inset-0 animate-went-live shadow-[inset_0_0_3rem] shadow-live" />}
        </div>
      </div>
      <div className="max-h-[45%] min-h-9 shrink-0 space-y-2 overflow-y-auto p-0.5">{footer}</div>
    </section>
  )
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="flex h-full items-center justify-center p-4 text-center text-dim">{children}</p>
}

function FrozenNote({ slot, state }: { slot: Slot; state: AppState }) {
  const hwnd = hwndOf(slot.item.url)
  const found = slot.item.kind === 'window' ? state.windows.find((w) => w.hwnd === hwnd) : undefined
  if (!found?.minimized && !found?.covered) return null
  return (
    <p className="absolute inset-x-0 bottom-0 bg-black/85 px-3 py-1.5 text-xs text-amber-300">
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
