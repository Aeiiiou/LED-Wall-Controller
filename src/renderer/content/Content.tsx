import type { ReactNode } from 'react'
import type { ItemReport, Slot } from '../../shared/types'
import { APP_CLOSED } from '../../shared/windows'
import { PdfPage } from './PdfPage'
import { TestPattern } from './TestPattern'
import { WindowCapture } from './WindowCapture'

interface Props {
  slot: Slot
  report: (report: ItemReport) => void
  /** Video differs between the wall and the preview, so each page supplies its own. */
  video: ReactNode
}

/** Used for both PREVIEW and the wall, so what the operator prepares is what appears. */
export function Content({ slot: { item, settings, page }, report, video }: Props) {
  const itemId = item.id
  switch (item.kind) {
    case 'pattern':
      return <TestPattern />
    case 'image':
      return (
        <img
          src={item.url}
          alt={item.title}
          className="h-full w-full"
          style={{ objectFit: settings.fit }}
          onError={() => report({ itemId, error: 'This image could not be opened. It may be damaged.' })}
        />
      )
    case 'video':
      return video
    case 'pdf':
      return (
        <PdfPage
          url={item.url}
          page={settings.page}
          onPages={(pageCount) => report({ itemId, pageCount })}
          onError={(error) => report({ itemId, error })}
        />
      )
    case 'window':
      return (
        <WindowCapture
          sourceId={item.url}
          fit={settings.fit}
          crop={settings.pageOnly ? page : null}
          onClosed={() => report({ itemId, error: APP_CLOSED })}
          onFailed={() => report({ itemId, error: 'This app’s window could not be mirrored. Try adding it again.' })}
        />
      )
    case 'slides':
      // Empty until PowerPoint has the deck open.
      return item.url ? (
        <WindowCapture
          sourceId={item.url}
          fit="contain"
          onClosed={() => report({ itemId, error: 'PowerPoint closed this presentation. Click it in the queue to open it again.' })}
          onFailed={() => report({ itemId, error: 'The slides could not be captured from PowerPoint.' })}
        />
      ) : null
    case 'website':
      // The main process places the website's own view here.
      return null
  }
}

export const VIDEO_ERROR = 'This video could not be played. Its format may not be supported.'
