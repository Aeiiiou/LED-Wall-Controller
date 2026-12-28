import { useEffect, useState } from 'react'
import type { Fit, PlaybackTime, Settings, SiteAction, SlideAction, Slot, Target } from '../../shared/types'
import { Button, inputStyle } from './ui'

interface Props {
  slot: Slot
  target: Target
  run: (action: () => Promise<void>) => void
}

/** The controls that apply to whatever kind of content is loaded. */
export function SettingsBar({ slot, target, run }: Props) {
  const { item, settings, pageCount, slides, page } = slot
  const api = window.wallControl
  const change = (patch: Partial<Settings>): void => run(() => api.setSettings(target, patch))
  const act = (action: SiteAction): void => run(() => api.siteAction(target, action))
  const turn = (action: SlideAction): void => run(() => api.slideAction(target, action))
  const row = 'flex flex-wrap items-center gap-2'

  switch (item.kind) {
    case 'pattern':
      return null
    case 'image':
      return <div className={row}><FitPicker fit={settings.fit} onChange={(fit) => change({ fit })} /></div>
    case 'video':
      return (
        <div className="space-y-2">
          {target === 'live' && <Timeline key={item.id} itemId={item.id} run={run} />}
          <div className={row}>
            {target === 'live' && (
              <Button variant="primary" onClick={() => change({ paused: !settings.paused })}>
                {settings.paused ? 'Play' : 'Pause'}
              </Button>
            )}
            <Button pressed={settings.loop} onClick={() => change({ loop: !settings.loop })}>Loop</Button>
            <label className="flex items-center gap-2 text-sm">
              Volume
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.volume}
                onChange={(e) => change({ volume: e.target.valueAsNumber })}
                className="w-24 accent-sky-500"
              />
            </label>
            <FitPicker fit={settings.fit} onChange={(fit) => change({ fit })} />
          </div>
        </div>
      )
    case 'pdf':
      return (
        <div className={row}>
          <Button disabled={settings.page <= 1} onClick={() => change({ page: settings.page - 1 })}>Previous page</Button>
          <Button disabled={settings.page >= (pageCount ?? 1)} onClick={() => change({ page: settings.page + 1 })}>Next page</Button>
          <span className="text-sm text-neutral-300 tabular-nums">
            {pageCount ? `Page ${settings.page} of ${pageCount}` : 'Loading…'}
          </span>
        </div>
      )
    case 'slides':
      if (!slides) return null
      return (
        <div className="space-y-3">
          <div className={row}>
            <Button onClick={() => turn('previous')}>Previous</Button>
            <Button variant="primary" onClick={() => turn('next')}>Next</Button>
            <Button disabled={slides.slide === 1} onClick={() => turn('first')}>First slide</Button>
            <span className="text-sm text-neutral-300 tabular-nums">Slide {slides.slide} of {slides.count}</span>
          </div>
          <div className="flex gap-3 text-sm">
            <div className="w-2/5 shrink-0 space-y-1">
              <h3 className="text-neutral-400">Next slide</h3>
              {slides.nextImage ? <img src={slides.nextImage} alt="Next slide" className="w-full rounded border border-neutral-700" /> : <p>This is the last slide.</p>}
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <h3 className="text-neutral-400">Notes, only on this screen</h3>
              <p className="max-h-40 overflow-y-auto text-base whitespace-pre-wrap">{slides.notes || 'No notes for this slide.'}</p>
            </div>
          </div>
        </div>
      )
    case 'window':
      return (
        <div className={row}>
          <label className="flex items-center gap-2 text-sm">
            Show by
            <select
              value={settings.place}
              onChange={(e) => change({ place: e.target.value as Settings['place'] })}
              className={inputStyle}
            >
              <option value="mirror">Mirroring (app stays on the laptop)</option>
              <option value="move">Moving the app to the wall</option>
            </select>
          </label>
          {settings.place === 'mirror' && <FitPicker fit={settings.fit} onChange={(fit) => change({ fit })} />}
          {settings.place === 'mirror' && page && (
            <Button pressed={settings.pageOnly} onClick={() => change({ pageOnly: !settings.pageOnly })}>Hide tabs and address bar</Button>
          )}
        </div>
      )
    case 'website':
      return (
        <div className={row}>
          <Button onClick={() => act('back')}>Back</Button>
          <Button onClick={() => act('reload')}>Reload</Button>
          <Button onClick={() => act('scroll-up')}>Scroll up</Button>
          <Button onClick={() => act('scroll-down')}>Scroll down</Button>
          <Button label="Zoom out" onClick={() => change({ zoom: settings.zoom - 0.25 })}>−</Button>
          <span className="text-sm text-neutral-300 tabular-nums">{Math.round(settings.zoom * 100)}%</span>
          <Button label="Zoom in" onClick={() => change({ zoom: settings.zoom + 0.25 })}>+</Button>
        </div>
      )
  }
}

function FitPicker({ fit, onChange }: { fit: Fit; onChange: (fit: Fit) => void }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      Fit
      <select value={fit} onChange={(e) => onChange(e.target.value as Fit)} className={inputStyle}>
        <option value="contain">Show all</option>
        <option value="cover">Fill and crop</option>
        <option value="fill">Stretch</option>
      </select>
    </label>
  )
}

const clock = (seconds: number): string =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

function Timeline({ itemId, run }: { itemId: string; run: Props['run'] }) {
  const [now, setNow] = useState<PlaybackTime | null>(null)

  useEffect(() => window.wallControl.onPlaybackTime((next) => next.itemId === itemId && setNow(next)), [itemId])

  function seek(time: number) {
    if (!now) return
    setNow({ ...now, time })
    run(() => window.wallControl.seek(time))
  }

  return (
    <div className="flex items-center gap-3 text-sm tabular-nums">
      <span>{clock(now?.time ?? 0)}</span>
      <input
        type="range"
        aria-label="Position in video"
        min={0}
        max={now?.duration ?? 0}
        step={0.1}
        value={now?.time ?? 0}
        disabled={!now}
        onChange={(e) => seek(e.target.valueAsNumber)}
        className="min-w-0 flex-1 accent-sky-500"
      />
      <span>{clock(now?.duration ?? 0)}</span>
    </div>
  )
}
