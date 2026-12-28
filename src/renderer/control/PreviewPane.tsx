import { useLayoutEffect, useRef } from 'react'
import type { ItemReport, Slot } from '../../shared/types'
import { Content, VIDEO_ERROR } from '../content/Content'

const report = (value: ItemReport): void => void window.wallControl.report(value).catch(console.error)

export function PreviewContent({ slot }: { slot: Slot }) {
  const { item, settings } = slot
  if (item.kind === 'website') return <SiteArea />
  return (
    <Content
      key={item.id}
      slot={slot}
      report={report}
      video={
        <video
          src={item.url}
          controls
          muted
          loop={settings.loop}
          className="h-full w-full"
          style={{ objectFit: settings.fit }}
          onError={() => report({ itemId: item.id, error: VIDEO_ERROR })}
        />
      }
    />
  )
}

/** Marks where the main process should place the live, clickable website view. */
function SiteArea() {
  const area = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const { setSiteBounds } = window.wallControl
    const send = (): void => {
      const { x, y, width, height } = area.current!.getBoundingClientRect()
      if (width && height) setSiteBounds({ x, y, width, height }).catch(console.error)
    }
    // Observers wait for the window to be drawn, which stops while another window covers it.
    send()
    const observer = new ResizeObserver(send)
    observer.observe(area.current!)
    // Anything above changing height moves the area without resizing it.
    observer.observe(document.body)
    window.addEventListener('scroll', send, { passive: true })
    return () => {
      observer.disconnect()
      window.removeEventListener('scroll', send)
      setSiteBounds(null).catch(console.error)
    }
  }, [])

  return <div ref={area} className="h-full w-full" />
}
