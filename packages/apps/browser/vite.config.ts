import { readFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { duyoViews } from '@duyojs/duyo/views/vite'

// Scripts and pictures only from this folder; searches go to DuckDuckGo.
// Inline styles are allowed because remochi's Input writes its own.
const CSP = [
  "default-src 'none'", "script-src 'self' file:", "style-src 'self' file: 'unsafe-inline'", "font-src 'self' file: data:",
  "img-src 'self' file: data:", "base-uri 'none'", 'form-action https://duckduckgo.com',
].join('; ')

/**
 * The start page is opened from disk, and a file:// page can't load a module:
 * so it is built as one classic script, and index.html is written to match.
 * The app's own entry, which only Nova's registry names, leads to it.
 */
const startPage = (): Plugin => ({
  name: 'vela-start-page',
  apply: 'build',
  generateBundle() {
    const page = readFileSync(new URL('index.html', import.meta.url), 'utf8')
      .replace('<title>', () => `<meta http-equiv="Content-Security-Policy" content="${CSP}" />\n    <title>`)
      .replace('./icon.svg', '../icon.svg')
      .replace('</head>', '  <link rel="stylesheet" href="start.css" />\n  </head>')
      .replace('<script type="module" src="/src/start/main.tsx">', '<script src="start.js">')
    this.emitFile({ type: 'asset', fileName: 'start/index.html', source: page })
    this.emitFile({
      type: 'asset',
      fileName: 'index.html',
      source: '<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>Vela</title><meta http-equiv="refresh" content="0; url=./start/index.html"></head></html>\n',
    })
  },
})

export default defineConfig({
  base: './',
  plugins: [duyoViews(), react(), startPage()],
  // Duyo ships TS source. Serve it through Vite's own pipeline rather than pre-bundling.
  optimizeDeps: { exclude: ['@duyojs/duyo'] },
  build: {
    modulePreload: false,
    cssCodeSplit: false,
    rollupOptions: {
      input: 'src/start/main.tsx',
      output: { format: 'iife', entryFileNames: 'start/start.js', assetFileNames: (a) => (a.names[0]?.endsWith('.css') ? 'start/start.css' : 'start/fonts/[name][extname]') },
    },
  },
  server: {
    port: 5181,
    strictPort: true,
    host: true,
  },
})
