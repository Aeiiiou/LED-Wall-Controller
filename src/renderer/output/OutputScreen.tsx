import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { ItemReport, OutputState, Slot } from '../../shared/types'
import { Content, VIDEO_ERROR } from '../content/Content'

const report = (value: ItemReport): void => void window.wallOutput.report(value).catch(console.error)

export function OutputScreen() {
  // Black until the real state is known, so nothing flashes on the wall.
  const [{ mode, slot, next }, setState] = useState<OutputState>({ mode: 'black', slot: null, next: null })

  useEffect(() => {
    let pushed = false
    const unsubscribe = window.wallOutput.onState((next) => {
      pushed = true
      setState(next)
    })
    window.wallOutput.getState().then((next) => !pushed && setState(next), console.error)
    return unsubscribe
  }, [])

  // The keys keep an item's elements, already loaded and running, when it goes from PREVIEW to live.
  return (
    <main className="relative h-screen w-screen cursor-none overflow-hidden bg-black">
      {slot && <Layer key={slot.item.id} slot={slot} isCurrent isLive={mode === 'live'} />}
      {next && <Layer key={next.item.id} slot={next} isCurrent={false} isLive={false} />}
    </main>
  )
}

/** One loaded item. Anything not live stays loaded but invisible and paused, so it can appear at once. */
function Layer({ slot, isLive, isCurrent }: { slot: Slot; isLive: boolean; isCurrent: boolean }) {
  // The app itself goes on the wall. Stay black until it has arrived and this window is hidden.
  const isMoved = slot.item.kind === 'window' && slot.settings.place === 'move'
  if (slot.error || isMoved) return null
  return (
    <div className={`absolute inset-0 ${isLive ? '' : 'invisible'}`}>
      <Content slot={slot} report={report} video={<WallVideo slot={slot} isLive={isLive} isCurrent={isCurrent} />} />
    </div>
  )
}

function WallVideo({ slot: { item, settings }, isLive, isCurrent }: { slot: Slot; isLive: boolean; isCurrent: boolean }) {
  const playing = isLive && !settings.paused
  const video = useRef<HTMLVideoElement>(null)
  const itemId = item.id

  useEffect(() => {
    const element = video.current!
    if (!playing) {
      element.pause()
      return
    }
    element.play().catch((error: unknown) => {
      // AbortError only means it was paused again. Real failures arrive through onError.
      if (!(error instanceof DOMException && error.name === 'AbortError')) console.error(error)
    })
  }, [playing])

  useEffect(() => {
    video.current!.volume = settings.volume
  }, [settings.volume])

  const seek = useEffectEvent((time: number) => {
    // Also while paused by Black Screen or Hide, but never for an item still in PREVIEW.
    if (isCurrent) video.current!.currentTime = time
  })
  useEffect(() => window.wallOutput.onSeek((time) => seek(time)), [])

  function reportTime() {
    const { currentTime, duration } = video.current!
    if (!Number.isFinite(duration)) return
    window.wallOutput.reportTime({ itemId, time: currentTime, duration }).catch(console.error)
  }

  return (
    <video
      ref={video}
      src={item.url}
      loop={settings.loop}
      className="h-full w-full"
      style={{ objectFit: settings.fit }}
      onTimeUpdate={reportTime}
      onLoadedMetadata={reportTime}
      onSeeked={reportTime}
      onEnded={() => report({ itemId, ended: true })}
      onError={() => report({ itemId, error: VIDEO_ERROR })}
    />
  )
}
