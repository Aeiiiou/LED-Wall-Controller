import { randomUUID } from 'node:crypto'
import { open } from 'node:fs/promises'
import { basename, extname, join, normalize, sep } from 'node:path'
import { protocol } from 'electron'
import type { ContentItem } from '../shared/types'
import { parseRange } from './range'

/**
 * One private scheme with two hosts:
 *   wallcontrol://app/…     the bundled pages
 *   wallcontrol://media/ID  a file the user picked. Pages never see or choose paths.
 */
const SCHEME = 'wallcontrol'
export const APP_ORIGIN = `${SCHEME}://app`

type MediaKind = 'image' | 'video' | 'pdf'

const MEDIA: Record<string, { kind: MediaKind; mime: string }> = {
  '.png': { kind: 'image', mime: 'image/png' },
  '.jpg': { kind: 'image', mime: 'image/jpeg' },
  '.jpeg': { kind: 'image', mime: 'image/jpeg' },
  '.gif': { kind: 'image', mime: 'image/gif' },
  '.webp': { kind: 'image', mime: 'image/webp' },
  '.avif': { kind: 'image', mime: 'image/avif' },
  '.bmp': { kind: 'image', mime: 'image/bmp' },
  '.svg': { kind: 'image', mime: 'image/svg+xml' },
  '.mp4': { kind: 'video', mime: 'video/mp4' },
  '.m4v': { kind: 'video', mime: 'video/mp4' },
  '.mov': { kind: 'video', mime: 'video/mp4' },
  '.webm': { kind: 'video', mime: 'video/webm' },
  '.mkv': { kind: 'video', mime: 'video/webm' },
  '.pdf': { kind: 'pdf', mime: 'application/pdf' }
}

/** Opened by PowerPoint, so pages never load these files. */
const SLIDES = ['.pptx', '.pptm', '.ppt', '.ppsx', '.ppsm', '.pps']

export const fileExtensions = [...Object.keys(MEDIA), ...SLIDES].map((ext) => ext.slice(1))

const APP_MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm'
}

const files = new Map<string, string>()

export function fileKind(path: string): MediaKind | 'slides' {
  const ext = extname(path).toLowerCase()
  if (SLIDES.includes(ext)) return 'slides'
  const type = MEDIA[ext]
  if (!type) throw new Error(`“${basename(path)}” is not a supported file type.`)
  return type.kind
}

/** Each load gets a new id, so the same file can be live and in PREVIEW independently. */
export function createFileItem(path: string): ContentItem {
  const id = randomUUID()
  files.set(id, path)
  const kind = fileKind(path)
  return { id, kind, title: basename(path), url: kind === 'slides' ? '' : `${SCHEME}://media/${id}` }
}

export const filePath = (itemId: string): string | undefined => files.get(itemId)

/** Lets pages load a picture that belongs to an item, for as long as the item is loaded. */
export function addPicture(itemId: string, path: string): string {
  const key = `${itemId}/${basename(path)}`
  files.set(key, path)
  return `${SCHEME}://media/${key}`
}

/** Forgets every file that is no longer loaded anywhere. */
export function retainFiles(ids: Set<string>): void {
  for (const id of files.keys()) if (!ids.has(id.split('/')[0]!)) files.delete(id)
}

/** Must run before the app is ready. */
export function registerScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: SCHEME,
      privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true }
    }
  ])
}

/** Default session only. Websites run in their own session, where this scheme doesn't exist. */
export function handleScheme(): void {
  const appRoot = join(import.meta.dirname, '../renderer')
  protocol.handle(SCHEME, async (request) => {
    const url = new URL(request.url)
    try {
      if (url.host === 'media') {
        const path = files.get(url.pathname.slice(1))
        const type = path && MEDIA[extname(path).toLowerCase()]
        if (type) return await serveFile(path, type.mime, request.headers.get('range'))
      } else if (url.host === 'app') {
        const path = normalize(join(appRoot, decodeURIComponent(url.pathname)))
        if (path.startsWith(appRoot + sep)) {
          return await serveFile(path, APP_MIME[extname(path)] ?? 'application/octet-stream', null)
        }
      }
    } catch (error) {
      console.error('Could not read a requested file', error)
    }
    return new Response('Not found', { status: 404 })
  })
}

const CHUNK = 1024 * 1024

async function serveFile(path: string, mime: string, rangeHeader: string | null): Promise<Response> {
  const file = await open(path)
  try {
    const { size } = await file.stat()
    const headers: Record<string, string> = {
      'Content-Type': mime,
      'Accept-Ranges': 'bytes',
      'Access-Control-Allow-Origin': '*'
    }
    const range = parseRange(rangeHeader, size)
    if (range === 'invalid') {
      await file.close()
      return new Response(null, { status: 416, headers: { ...headers, 'Content-Range': `bytes */${size}` } })
    }

    let position = range?.start ?? 0
    const end = range?.end ?? size - 1
    headers['Content-Length'] = String(end - position + 1)
    if (range) headers['Content-Range'] = `bytes ${range.start}-${range.end}/${size}`

    const body = new ReadableStream<Uint8Array<ArrayBuffer>>({
      async pull(controller) {
        const length = Math.min(CHUNK, end - position + 1)
        const chunk = new Uint8Array(Math.max(length, 0))
        const bytesRead = length > 0 ? (await file.read(chunk, 0, length, position)).bytesRead : 0
        if (bytesRead === 0) {
          await file.close()
          controller.close()
          return
        }
        position += bytesRead
        controller.enqueue(chunk.subarray(0, bytesRead))
      },
      cancel: () => file.close()
    })
    return new Response(body, { status: range ? 206 : 200, headers })
  } catch (error) {
    await file.close()
    throw error
  }
}
