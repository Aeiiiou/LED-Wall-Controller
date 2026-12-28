import { useEffect, useState } from 'react'
import type { OutputMode } from '../../shared/types'

export function OutputScreen() {
  // Black until the real mode is known, so nothing flashes on the wall.
  const [mode, setMode] = useState<OutputMode>('black')

  useEffect(() => {
    let pushed = false
    const unsubscribe = window.wallOutput.onMode((next) => {
      pushed = true
      setMode(next)
    })
    window.wallOutput.getMode().then((next) => !pushed && setMode(next), console.error)
    return unsubscribe
  }, [])

  return (
    <main className="h-screen w-screen cursor-none overflow-hidden bg-black">
      {mode === 'live' && <TestPattern />}
    </main>
  )
}

const BARS = ['#808080', '#ffff00', '#00ffff', '#00ff00', '#ff00ff', '#ff0000', '#0000ff']

/** Stands in for real content. The border shows whether every edge of the wall is covered. */
function TestPattern() {
  return (
    <div className="relative flex h-full w-full border-4 border-white">
      {BARS.map((color) => (
        <div key={color} className="flex-1" style={{ backgroundColor: color }} />
      ))}
      <div className="absolute inset-0 flex items-center justify-center">
        <p className="bg-black px-[4vw] py-[2vw] text-[4vw] font-bold text-white">WallControl test pattern</p>
      </div>
    </div>
  )
}
