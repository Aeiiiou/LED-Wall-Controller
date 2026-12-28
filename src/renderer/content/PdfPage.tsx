import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy, RenderingCancelledException } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { useEffect, useEffectEvent, useRef, useState } from 'react'

GlobalWorkerOptions.workerSrc = workerUrl

const asset = (folder: string): string => new URL(`/pdfjs/${folder}/`, location.href).href

interface Props {
  url: string
  page: number
  onPages: (count: number) => void
  onError: (message: string) => void
}

/** Shows one PDF page as large as fits. The previous page stays up until the next is drawn. */
export function PdfPage({ url, page, onPages, onError }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })

  const loaded = useEffectEvent((next: PDFDocumentProxy) => {
    setDoc(next)
    onPages(next.numPages)
  })
  const failed = useEffectEvent((error: unknown) => {
    console.error(error)
    const locked = error instanceof Error && error.name === 'PasswordException'
    onError(locked ? 'This PDF is password protected.' : 'This PDF could not be opened. It may be damaged.')
  })

  useEffect(() => {
    let active = true
    const task = getDocument({
      url,
      cMapUrl: asset('cmaps'),
      standardFontDataUrl: asset('standard_fonts'),
      wasmUrl: asset('wasm'),
      iccUrl: asset('iccs')
    })
    task.promise.then(
      (next) => active && loaded(next),
      (error: unknown) => active && failed(error)
    )
    return () => {
      active = false
      setDoc(null)
      void task.destroy()
    }
  }, [url])

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setSize({ width: entry.contentRect.width, height: entry.contentRect.height })
    })
    observer.observe(box.current!)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!doc || !size.width || !size.height) return
    let cancel = (): void => {}
    let active = true

    async function draw(source: PDFDocumentProxy) {
      const pdfPage = await source.getPage(Math.min(page, source.numPages))
      if (!active) return
      const natural = pdfPage.getViewport({ scale: 1 })
      const fit = Math.min(size.width / natural.width, size.height / natural.height)
      const viewport = pdfPage.getViewport({ scale: fit * devicePixelRatio })
      const buffer = document.createElement('canvas')
      buffer.width = Math.round(viewport.width)
      buffer.height = Math.round(viewport.height)
      const render = pdfPage.render({ canvas: buffer, viewport })
      cancel = () => render.cancel()
      await render.promise
      const target = canvas.current
      if (!active || !target) return
      target.width = buffer.width
      target.height = buffer.height
      target.style.width = `${natural.width * fit}px`
      target.style.height = `${natural.height * fit}px`
      target.getContext('2d')!.drawImage(buffer, 0, 0)
    }
    draw(doc).catch((error: unknown) => {
      if (active && !(error instanceof RenderingCancelledException)) failed(error)
    })
    return () => {
      active = false
      cancel()
    }
  }, [doc, page, size])

  return (
    <div ref={box} className="flex h-full w-full items-center justify-center overflow-hidden">
      <canvas ref={canvas} width={0} height={0} />
    </div>
  )
}
