import { useEffect, useRef, useState } from 'react'
import type { WindowInfo, WindowPicture } from '../../shared/types'
import { captureId } from '../../shared/windows'
import { WindowCapture } from '../content/WindowCapture'
import { focusRing } from './ui'

const REFRESH_MS = 3000
/** Long enough that moving the pointer across the cards starts nothing. */
const LIVE_DELAY_MS = 350

interface Props {
  windows: WindowInfo[]
  error: string | null
  run: (action: () => Promise<void>) => void
}

/** Shows what is in each open window. Pictures are only taken while this is on screen. */
export function OpenApps({ windows, error, run }: Props) {
  const pictures = usePictures(windows)
  if (error || !windows.length) return <p className="p-2 text-dim">{error ?? 'No other apps are open. Open one and it appears here.'}</p>
  return (
    <ul className="flex h-full items-start gap-3 overflow-x-auto overflow-y-hidden px-1 pt-1 [container-type:size]">
      {windows.map((w) => (
        <li key={w.hwnd} className="shrink-0">
          <AppCard window={w} picture={pictures.get(w.hwnd)} onAdd={() => run(() => window.wallControl.addWindow(w.hwnd))} />
        </li>
      ))}
    </ul>
  )
}

function usePictures(windows: WindowInfo[]): Map<number, WindowPicture> {
  const [pictures, setPictures] = useState(new Map<number, WindowPicture>())
  const open = windows.map((w) => w.hwnd).join()

  useEffect(() => {
    let timer: number | undefined
    let active = true
    const refresh = async (): Promise<void> => {
      try {
        const next = await window.wallControl.getPictures()
        if (active) setPictures(new Map(next.map((p) => [p.hwnd, p])))
      } catch (error) {
        console.error(error)
      }
      if (active) timer = window.setTimeout(refresh, REFRESH_MS)
    }
    void refresh()
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [open])

  return pictures
}

function AppCard({ window: w, picture, onAdd }: { window: WindowInfo; picture: WindowPicture | undefined; onAdd: () => void }) {
  const [live, setLive] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  function start() {
    window.clearTimeout(timer.current)
    if (!w.minimized) timer.current = window.setTimeout(() => setLive(true), LIVE_DELAY_MS)
  }
  function stop() {
    window.clearTimeout(timer.current)
    setLive(false)
  }

  return (
    <button
      type="button"
      aria-label={`Add ${w.title}`}
      title={w.app ? `${w.title}\n${w.app}` : w.title}
      // An accidental double-click must not add the window twice.
      onClick={(e) => e.detail < 2 && onAdd()}
      onPointerEnter={start}
      onPointerLeave={stop}
      onFocus={start}
      onBlur={stop}
      className={`group flex cursor-pointer flex-col overflow-hidden rounded-xl border border-line bg-raised text-left transition hover:-translate-y-0.5 hover:border-accent ${focusRing}`}
    >
      {/* As tall as the panel allows, less the title and a scrollbar. */}
      <span className="relative block aspect-video h-[calc(100cqh-3.25rem)] bg-black">
        {picture?.picture ? (
          <img src={picture.picture} alt="" className="absolute inset-0 h-full w-full object-contain" />
        ) : (
          <span className="absolute inset-0 flex items-center justify-center">
            {picture?.icon ? <img src={picture.icon} alt="" className="h-10 w-10" /> : <span className="text-3xl text-dim">{(w.app || w.title)[0]}</span>}
          </span>
        )}
        {live && !w.minimized && (
          <span className="absolute inset-0"><WindowCapture sourceId={captureId(w.hwnd)} fit="contain" onClosed={stop} onFailed={stop} /></span>
        )}
        {w.minimized && <span className="absolute top-2 left-2 rounded bg-black/80 px-2 py-0.5 text-xs">Minimized</span>}
        <span className="absolute right-2 bottom-2 rounded-lg bg-accent px-3 py-1 text-sm font-semibold text-white opacity-0 shadow transition group-hover:opacity-100 group-focus-visible:opacity-100">
          + Add to queue
        </span>
      </span>
      {/* Takes its width from the picture, however long the title is. */}
      <span className="w-0 min-w-full shrink-0 truncate px-3 py-1.5 text-sm">{w.title}</span>
    </button>
  )
}
