import { useEffect, useEffectEvent, useRef } from 'react'
import type { Fit, Rect } from '../../shared/types'

interface Props {
  sourceId: string
  fit: Fit
  /** Shows only this part, given as fractions of the window's size. */
  crop?: Rect | null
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

const percent = (fraction: number): string => `${Math.max(0, fraction * 100)}%`
const viewBox = ({ x, y, width, height }: Rect): string =>
  `inset(${percent(y)} ${percent(1 - x - width)} ${percent(1 - y - height)} ${percent(x)})`

/** A live picture of another app's window. */
export function WindowCapture({ sourceId, fit, crop, onClosed, onFailed }: Props) {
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

  const style = { objectFit: fit, objectViewBox: crop ? viewBox(crop) : 'none' }
  return <video ref={video} autoPlay muted className="h-full w-full" style={style} />
}
