import { resolve } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'
import type { Plugin } from 'vite'

const csp = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:"

/** Build only: the dev server needs an inline script for React hot reload. */
const cspPlugin: Plugin = {
  name: 'wallcontrol-csp',
  apply: 'build',
  transformIndexHtml: () => [
    { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: csp }, injectTo: 'head-prepend' }
  ]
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
    plugins: [react(), tailwindcss(), cspPlugin],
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
