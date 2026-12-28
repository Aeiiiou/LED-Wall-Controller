import type { AppState, Slot } from '../../shared/types'

/** Notes and the next slide of each loaded presentation, large enough to read while speaking. */
export function NotesView({ live, preview }: Pick<AppState, 'live' | 'preview'>) {
  const decks = [
    { slot: live, tag: 'LED WALL', style: 'bg-live text-white' },
    { slot: preview, tag: 'PREVIEW', style: 'bg-preview text-black' }
  ].filter(({ slot }) => slot?.slides && !slot.error)

  if (!decks.length) {
    return <p className="flex h-full items-center justify-center text-dim">Prepare or show a PowerPoint presentation to see its notes here.</p>
  }
  return (
    <div className="flex h-full gap-6 px-1">
      {decks.map(({ slot, tag, style }) => <Deck key={slot!.item.id} slot={slot!} tag={tag} tagStyle={style} />)}
    </div>
  )
}

function Deck({ slot, tag, tagStyle }: { slot: Slot; tag: string; tagStyle: string }) {
  const { slide, count, notes, nextImage } = slot.slides!
  return (
    <section aria-label={`Notes, ${tag}`} className="flex min-w-0 flex-1 gap-4">
      <div className="flex w-1/3 max-w-60 min-w-40 shrink-0 flex-col gap-1.5 text-sm">
        <p className="flex items-center gap-2 tabular-nums">
          <span className={`shrink-0 rounded px-2 py-0.5 text-xs font-bold ${tagStyle}`}>{tag}</span>
          Slide {slide} of {count}
        </p>
        <h3 className="text-dim">{nextImage ? 'Next slide' : 'This is the last slide.'}</h3>
        {/* As large as the space left allows, so it is never cut off. */}
        {nextImage && <div className="min-h-0 flex-1"><img src={nextImage} alt="Next slide" className="max-h-full max-w-full rounded-lg border border-line" /></div>}
      </div>
      {/* A new slide starts at the top of its notes. */}
      <p key={slide} tabIndex={0} className="min-w-0 flex-1 animate-appear overflow-y-auto text-xl leading-relaxed whitespace-pre-wrap outline-none">
        {notes || <span className="text-dim">No notes for this slide.</span>}
      </p>
    </section>
  )
}
