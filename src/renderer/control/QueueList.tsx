import { useState } from 'react'
import type { AppState, QueueEntry } from '../../shared/types'
import { Button } from './ui'

const KIND: Record<QueueEntry['kind'], string> = { image: 'Image', video: 'Video', pdf: 'PDF', slides: 'PowerPoint', website: 'Website', window: 'App' }

interface Props {
  state: AppState
  nextId: string | null
  run: (action: () => Promise<void>) => void
}

export function QueueList({ state: { queue, preview, live, mode }, nextId, run }: Props) {
  const [dragged, setDragged] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const api = window.wallControl

  function endDrag() {
    setDragged(null)
    setOver(null)
  }

  return (
    <section aria-label="Queue" className="min-w-0 space-y-3">
      <h2 className="font-medium">Queue</h2>
      <p className="text-sm text-neutral-400">
        {queue.length
          ? 'Click an item to prepare it in PREVIEW. Drag to reorder.'
          : 'Files, websites and apps you add are kept here, in order, until you remove them.'}
      </p>
      <ol className="space-y-2 overflow-y-auto lg:max-h-[calc(100vh-16rem)]">
        {queue.map((entry, index) => (
          <li
            key={entry.id}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.effectAllowed = 'move'
              setDragged(entry.id)
            }}
            onDragOver={(e) => {
              if (!dragged) return
              e.preventDefault()
              setOver(entry.id)
            }}
            onDrop={(e) => {
              e.preventDefault()
              if (dragged && dragged !== entry.id) run(() => api.moveEntry(dragged, index))
              endDrag()
            }}
            onDragEnd={endDrag}
            className={`flex items-center gap-1 rounded border bg-neutral-900 pr-2 ${
              over === entry.id && dragged !== entry.id ? 'border-sky-400' : 'border-neutral-700'
            } ${dragged === entry.id ? 'opacity-50' : ''}`}
          >
            <button
              type="button"
              onClick={() => run(() => api.previewEntry(entry.id))}
              className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded px-2 py-2 text-left hover:bg-neutral-800 focus-visible:outline-2 focus-visible:outline-sky-400"
            >
              <span className="w-5 shrink-0 text-right text-sm text-neutral-400 tabular-nums">{index + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate" title={entry.title}>{entry.title}</span>
                <span className="mt-0.5 flex items-center gap-1.5">
                  <span className="text-sm text-neutral-400">{KIND[entry.kind]}</span>
                  {entry.missing && <Tag style="bg-amber-400 text-black">{entry.kind === 'window' ? 'NOT OPEN' : 'FILE MISSING'}</Tag>}
                  {live?.entryId === entry.id &&
                    (mode === 'live' ? <Tag style="bg-red-600 text-white">LIVE</Tag> : <Tag style="bg-neutral-600 text-white">LOADED</Tag>)}
                  {preview?.entryId === entry.id && <Tag style="bg-emerald-700 text-white">PREVIEW</Tag>}
                  {nextId === entry.id && <Tag style="bg-neutral-200 text-black">NEXT</Tag>}
                </span>
              </span>
            </button>
            <Button label={`Move ${entry.title} up`} disabled={index === 0} onClick={() => run(() => api.moveEntry(entry.id, index - 1))}>↑</Button>
            <Button label={`Move ${entry.title} down`} disabled={index === queue.length - 1} onClick={() => run(() => api.moveEntry(entry.id, index + 1))}>↓</Button>
            <Button label={`Remove ${entry.title}`} onClick={() => run(() => api.removeEntry(entry.id))}>✕</Button>
          </li>
        ))}
      </ol>
    </section>
  )
}

function Tag({ style, children }: { style: string; children: string }) {
  return <span className={`shrink-0 rounded px-2 py-0.5 text-xs font-bold ${style}`}>{children}</span>
}
