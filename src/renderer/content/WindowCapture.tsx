import { useEffect, useEffectEvent, useRef } from 'react'
import type { Fit } from '../../shared/types'

interface Props {
  sourceId: string
  fit: Fit
  onClosed: () => void
  onFailed?: () => void
}

/** Chromium's own options for capturing a window, which the standard types leave out. */
const constraints = (sourceId: string) =>
  ({
    audio: false,
    video: {
      mandatory: {
        chromeMediaSource: 'desktop',
        chromeMediaSourceId: sourceId,
        maxFrameRate: 60,
        maxWidth: 3840,
        maxHeight: 2160
      }
    }
  }) as MediaStreamConstraints

/** A live picture of another app's window. */
export function WindowCapture({ sourceId, fit, onClosed, onFailed }: Props) {
  const video = useRef<HTMLVideoElement>(null)
  const closed = useEffectEvent(onClosed)
  const failed = useEffectEvent((error: unknown) => {
    console.error(error)
    onFailed?.()
  })

  useEffect(() => {
    let active = true
    let stream: MediaStream | null = null
    navigator.mediaDevices.getUserMedia(constraints(sourceId)).then(
      (next) => {
        if (!active) {
          next.getTracks().forEach((track) => track.stop())
          return
        }
        stream = next
        next.getVideoTracks()[0]?.addEventListener('ended', () => active && closed())
        video.current!.srcObject = next
      },
      (error: unknown) => active && failed(error)
    )
    return () => {
      active = false
      stream?.getTracks().forEach((track) => track.stop())
    }
  }, [sourceId])

  return <video ref={video} autoPlay muted className="h-full w-full" style={{ objectFit: fit }} />
}
