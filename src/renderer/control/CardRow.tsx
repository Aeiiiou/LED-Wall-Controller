import { useEffect, useRef, useState } from 'react'
import type { AppState, CardPicture, SavedItem, Slot } from '../../shared/types'
import { captureId } from '../../shared/windows'
import { WindowCapture } from '../content/WindowCapture'
import { focusRing } from './ui'

const REFRESH_MS = 3000
/** Something was just added or opened, so its picture is wanted soon. */
const SOON_MS = 250
/** Long enough that moving the pointer across the cards starts nothing. */
const LIVE_DELAY_MS = 350

interface Props {
  state: AppState
  run: (action: () => Promise<void>) => void
}

/** Everything that can go on the wall: files and websites that were added, then every open app. */
export function CardRow({ state: { saved, windows, windowsError, preview, live, mode }, run }: Props) {
  const api = window.wallControl
  const pictures = usePictures([...saved.map((s) => s.id), ...windows.map((w) => String(w.hwnd))])
  const newest = useRef<HTMLLIElement>(null)
  const count = useRef(saved.length)

  useEffect(() => {
    if (saved.length > count.current) newest.current?.scrollIntoView({ inline: 'nearest', block: 'nearest' })
    count.current = saved.length
  }, [saved.length])

  const statusOf = (isIt: (slot: Slot) => boolean): Status => {
    if (live && isIt(live)) return mode === 'live' ? 'live' : 'loaded'
    return preview && isIt(preview) ? 'preview' : null
  }

  return (
    <ul
      aria-label="Things to show"
      // A mouse wheel only scrolls up and down, and this row goes sideways.
      onWheel={(e) => (e.currentTarget.scrollLeft += e.deltaY)}
      className="flex h-full items-start gap-3 overflow-x-auto overflow-y-hidden px-1 pt-1 [container-type:size]"
    >
      {saved.map((item, index) => (
        <li key={item.id} ref={index === saved.length - 1 ? newest : null} className="shrink-0 animate-rise">
          <Card
            title={item.title}
            detail={KIND[item.kind]}
            note={item.missing ? 'File missing' : null}
            status={statusOf((slot) => slot.savedId === item.id)}
            picture={pictures.get(item.id)}
            onPick={() => run(() => api.previewSaved(item.id))}
            onRemove={() => run(() => api.removeSaved(item.id))}
          />
        </li>
      ))}
      {saved.length > 0 && windows.length > 0 && <li aria-hidden className="mx-1 h-[calc(100cqh-1.25rem)] w-px shrink-0 bg-line" />}
      {windows.map((w) => (
        <li key={w.hwnd} className="shrink-0 animate-rise">
          <Card
            title={w.title}
            detail={w.app}
            note={w.minimized ? 'Minimized' : null}
            status={statusOf((slot) => slot.item.url === captureId(w.hwnd))}
            picture={pictures.get(String(w.hwnd))}
            liveSource={w.minimized ? null : captureId(w.hwnd)}
            onPick={() => run(() => api.previewWindow(w.hwnd))}
          />
        </li>
      ))}
      {!windows.length && <li className="self-center p-3 text-sm text-dim">{windowsError ?? 'Open an app and it appears here.'}</li>}
    </ul>
  )
}

const KIND: Record<SavedItem['kind'], string> = { image: 'Image', video: 'Video', pdf: 'PDF', slides: 'PowerPoint', website: 'Website' }

/** Asks for new pictures every few seconds, only while the row is on screen. */
function usePictures(keys: string[]): Map<string, CardPicture> {
  const [pictures, setPictures] = useState(new Map<string, CardPicture>())
  const wanted = keys.join()

  useEffect(() => {
    let timer: number | undefined
    let active = true
    const refresh = async (): Promise<void> => {
      let delay = REFRESH_MS
      try {
        const next = new Map((await window.wallControl.getPictures()).map((p) => [p.key, p]))
        if (active) setPictures(next)
        if (wanted && wanted.split(',').some((key) => !next.has(key))) delay = SOON_MS
      } catch (error) {
        console.error(error)
      }
      if (active) timer = window.setTimeout(refresh, delay)
    }
    void refresh()
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [wanted])

  return pictures
}

type Status = 'live' | 'loaded' | 'preview' | null

const STATUS: Record<NonNullable<Status>, { label: string; tag: string; border: string }> = {
  live: { label: 'LIVE', tag: 'bg-live text-white', border: 'border-live ring-1 ring-live' },
  loaded: { label: 'LOADED', tag: 'bg-slate-600 text-white', border: 'border-slate-500' },
  preview: { label: 'PREVIEW', tag: 'bg-preview text-black', border: 'border-preview ring-1 ring-preview' }
}

interface CardProps {
  title: string
  detail: string
  /** Something the operator should know, such as a missing file. */
  note: string | null
  status: Status
  picture: CardPicture | undefined
  /** What to play while pointed at. */
  liveSource?: string | null
  onPick: () => void
  onRemove?: () => void
}

function Card({ title, detail, note, status, picture, liveSource = null, onPick, onRemove }: CardProps) {
  const [playing, setPlaying] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  function start() {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setPlaying(true), LIVE_DELAY_MS)
  }
  function stop() {
    window.clearTimeout(timer.current)
    setPlaying(false)
  }

  return (
    <div className="group relative">
      <button
        type="button"
        aria-label={`Prepare ${title}`}
        title={detail ? `${title}\n${detail}` : title}
        onClick={onPick}
        onPointerEnter={start}
        onPointerLeave={stop}
        onFocus={start}
        onBlur={stop}
        className={`flex cursor-pointer flex-col overflow-hidden rounded-xl border bg-raised text-left transition hover:-translate-y-0.5 ${focusRing} ${
          status ? STATUS[status].border : 'border-line hover:border-accent'
        }`}
      >
        {/* As tall as the panel allows, less the title and a scrollbar. */}
        <span className="relative block aspect-video h-[calc(100cqh-3.25rem)] bg-black">
          {picture?.picture ? (
            <img src={picture.picture} alt="" className="absolute inset-0 h-full w-full animate-appear object-contain" />
          ) : (
            <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-dim">
              {picture?.icon ? <img src={picture.icon} alt="" className="h-10 w-10" /> : <span className="text-3xl">{(detail || title)[0]}</span>}
              <span className="text-xs">{detail}</span>
            </span>
          )}
          {playing && liveSource && (
            <span className="absolute inset-0"><WindowCapture sourceId={liveSource} fit="contain" onClosed={stop} onFailed={stop} /></span>
          )}
          <span className="absolute top-2 left-2 flex gap-1 text-xs">
            {status && <span className={`rounded px-2 py-0.5 font-bold ${STATUS[status].tag}`}>{STATUS[status].label}</span>}
            {note && <span className="rounded bg-amber-400 px-2 py-0.5 font-medium text-black">{note}</span>}
          </span>
        </span>
        {/* Takes its width from the picture, however long the title is. */}
        <span className="w-0 min-w-full shrink-0 truncate px-3 py-1.5 text-sm">{title}</span>
      </button>
      {onRemove && (
        <button
          type="button"
          aria-label={`Remove ${title}`}
          title="Remove from this list. The file itself is kept."
          onClick={onRemove}
          className={`absolute top-1.5 right-1.5 h-7 w-7 cursor-pointer rounded-full bg-black/75 text-sm opacity-0 transition group-hover:opacity-100 hover:bg-live focus-visible:opacity-100 ${focusRing}`}
        >
          ✕
        </button>
      )}
    </div>
  )
}
