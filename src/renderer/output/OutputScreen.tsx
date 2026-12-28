import { useEffect, useRef, useState } from 'react'
import type { ItemReport, OutputState, Slot } from '../../shared/types'
import { Content, VIDEO_ERROR } from '../content/Content'

const report = (value: ItemReport): void => void window.wallOutput.report(value).catch(console.error)

export function OutputScreen() {
  // Black until the real state is known, so nothing flashes on the wall.
  const [{ mode, slot }, setState] = useState<OutputState>({ mode: 'black', slot: null })

  useEffect(() => {
    let pushed = false
    const unsubscribe = window.wallOutput.onState((next) => {
      pushed = true
      setState(next)
    })
    window.wallOutput.getState().then((next) => !pushed && setState(next), console.error)
    return unsubscribe
  }, [])

  const isLive = mode === 'live'
  return (
    <main className="h-screen w-screen cursor-none overflow-hidden bg-black">
      {/* Black Screen hides the content but keeps it loaded, so Restore continues where it was. */}
      <div className={`h-full w-full ${isLive ? '' : 'invisible'}`}>
        {slot && !slot.error && (
          <Content
            key={slot.item.id}
            slot={slot}
            report={report}
            video={<WallVideo slot={slot} playing={isLive && !slot.settings.paused} />}
          />
        )}
      </div>
    </main>
  )
}

function WallVideo({ slot: { item, settings }, playing }: { slot: Slot; playing: boolean }) {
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

  useEffect(() => window.wallOutput.onSeek((time) => (video.current!.currentTime = time)), [])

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
