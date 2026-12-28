import { createReadStream, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'
import type { Plugin } from 'vite'

const csp = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: wallcontrol://media",
  'media-src wallcontrol://media',
  "connect-src 'self' wallcontrol://media",
  "font-src 'self' data: blob:"
].join('; ')

/** Build only: the dev server needs an inline script for React hot reload. */
const cspPlugin: Plugin = {
  name: 'wallcontrol-csp',
  apply: 'build',
  transformIndexHtml: () => [
    { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: csp }, injectTo: 'head-prepend' }
  ]
}

/** Serves the fonts, character maps and decoders PDF.js loads on demand, at /pdfjs/. */
function pdfjsAssets(): Plugin {
  const root = resolve(import.meta.dirname, 'node_modules/pdfjs-dist')
  const folders = ['cmaps', 'standard_fonts', 'wasm', 'iccs']
  return {
    name: 'wallcontrol-pdfjs-assets',
    configureServer(server) {
      server.middlewares.use('/pdfjs', (req, res, next) => {
        const path = resolve(root, `.${decodeURIComponent((req.url ?? '').split('?')[0]!)}`)
        const allowed = folders.some((folder) => path.startsWith(join(root, folder) + sep))
        if (!allowed || !statSync(path, { throwIfNoEntry: false })?.isFile()) return next()
        if (path.endsWith('.wasm')) res.setHeader('Content-Type', 'application/wasm')
        if (path.endsWith('.js')) res.setHeader('Content-Type', 'text/javascript')
        createReadStream(path).pipe(res)
      })
    },
    generateBundle() {
      for (const folder of folders) {
        for (const name of readdirSync(join(root, folder))) {
          this.emitFile({ type: 'asset', fileName: `pdfjs/${folder}/${name}`, source: readFileSync(join(root, folder, name)) })
        }
      }
    }
  }
}

export default defineConfig({
  main: {},
  preload: {
    build: {
      // Sandboxed preloads cannot load sibling chunks, so each must be one CommonJS file.
      isolatedEntries: true,
      externalizeDeps: false,
      rollupOptions: {
        input: {
          control: resolve(import.meta.dirname, 'src/preload/control.ts'),
          output: resolve(import.meta.dirname, 'src/preload/output.ts')
        },
        output: { format: 'cjs', entryFileNames: '[name].cjs' }
      }
    }
  },
  renderer: {
    root: 'src/renderer',
    plugins: [react(), tailwindcss(), cspPlugin, pdfjsAssets()],
    build: {
      rollupOptions: {
        input: {
          control: resolve(import.meta.dirname, 'src/renderer/control/index.html'),
          output: resolve(import.meta.dirname, 'src/renderer/output/index.html')
        }
      }
    }
  }
})
