import type { WebContents } from 'electron'

const INTERVAL_MS = 1000
const WIDTH = 640

/** Sends small pictures of what is really on the wall, for the LIVE monitor. */
export function startSnapshots(source: () => WebContents | null, send: (dataUrl: string) => void): void {
  let busy = false
  setInterval(async () => {
    const contents = source()
    if (!contents || busy) return
    busy = true
    try {
      const image = await contents.capturePage()
      // The wall may have changed while capturing. Never show an old picture as live.
      if (!image.isEmpty() && source() === contents) {
        send(`data:image/jpeg;base64,${image.resize({ width: WIDTH }).toJPEG(70).toString('base64')}`)
      }
    } catch {
      // The page went away mid-capture. The next tick tries again.
    } finally {
      busy = false
    }
  }, INTERVAL_MS)
}
