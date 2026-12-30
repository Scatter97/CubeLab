import path from 'node:path'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import type { Connect, Plugin } from 'vite'
import { defineConfig } from 'vitest/config'
import { VitePWA } from 'vite-plugin-pwa'

const SEARCH_WORKER_FILE_PLACEHOLDER = '__CUBELAB_SEARCH_WORKER_FILE__'
const SEARCH_WORKER_FILE_MODULE = '/src/lib/searchWorkerFile.ts'

/**
 * Vercel's `cleanUrls` serves `privacy.html` and `terms.html` at extensionless
 * paths. Mirror that rewrite in the Vite dev and preview servers so the public
 * legal links work locally before deployment.
 */
function legalPagesPlugin(): Plugin {
  const rewrite: Connect.NextHandleFunction = (request, _response, next) => {
    const url = request.url
    if (!url) return next()
    const queryIndex = url.indexOf('?')
    const pathname = queryIndex === -1 ? url : url.slice(0, queryIndex)
    const query = queryIndex === -1 ? '' : url.slice(queryIndex)
    if (pathname === '/privacy' || pathname === '/privacy/') {
      request.url = `/privacy.html${query}`
    } else if (pathname === '/terms' || pathname === '/terms/') {
      request.url = `/terms.html${query}`
    }
    next()
  }
  return {
    name: 'cubelab-legal-pages',
    configureServer(server) {
      server.middlewares.use(rewrite)
    },
    configurePreviewServer(server) {
      server.middlewares.use(rewrite)
    },
  }
}

/**
 * `cubing.js` resolves its worker entry with `import.meta.resolve`, which keeps
 * the logical filename instead of the hashed production filename. Give the app
 * the emitted chunk URL so the shared scramble coordinator can replace it
 * before constructing the worker. That keeps construction synchronous and
 * therefore attributable to the request that initiated it.
 */
function scrambleWorkerUrlPlugin(): Plugin {
  let building = false
  return {
    name: 'cubelab-scramble-worker-url',
    configResolved(config) {
      building = config.command === 'build'
    },
    transform(code, id) {
      if (!id.endsWith(SEARCH_WORKER_FILE_MODULE)) return null
      // Keep the marker for generateBundle in a production build. Development
      // and tests use cubing.js's own resolved URL directly.
      return building
        ? null
        : code.replace(SEARCH_WORKER_FILE_PLACEHOLDER, '')
    },
    generateBundle(_options, bundle) {
      if (!building) return
      const workerChunk = Object.values(bundle).find(
        (entry) =>
          entry.type === 'chunk' &&
          (entry.name === 'search-worker-entry' ||
            entry.fileName.includes('search-worker-entry')),
      )
      if (!workerChunk) {
        throw new Error('Could not find the emitted cubing.js search worker.')
      }
      let replaced = false
      for (const entry of Object.values(bundle)) {
        if (
          entry.type !== 'chunk' ||
          !entry.code.includes(SEARCH_WORKER_FILE_PLACEHOLDER)
        ) {
          continue
        }
        // Replace the bare marker so it works whether the minifier kept a
        // quoted string or emitted a template literal.
        entry.code = entry.code.replaceAll(
          SEARCH_WORKER_FILE_PLACEHOLDER,
          workerChunk.fileName,
        )
        replaced = true
      }
      if (!replaced) {
        throw new Error('Could not inject the cubing.js search worker URL.')
      }
    },
  }
}

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  optimizeDeps: {
    exclude: ['cubing'],
  },
  plugins: [
    tailwindcss(),
    legalPagesPlugin(),
    scrambleWorkerUrlPlugin(),
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: [
        'favicon.svg',
        'app-icon-192.png',
        'app-icon-512.png',
        'app-icon-maskable-512.png',
        'apple-touch-icon.png',
      ],
      manifest: {
        name: 'CubeLab — Speedcubing Timer',
        short_name: 'CubeLab',
        description:
          'A focused, offline-first speedcubing timer with official WCA scrambles for 18 events, inspection, and local solve history.',
        // Omit manifest theme_color so Firefox for Android PWAs follow the OS
        // light/dark system bars instead of locking them white. Chrome and
        // Safari use the dynamic <meta name="theme-color"> in index.html/useTheme.
        theme_color: undefined,
        background_color: '#e9edf1',
        display: 'standalone',
        orientation: 'portrait-primary',
        start_url: '/',
        scope: '/',
        categories: ['utilities', 'sports'],
        // Rendered from public/favicon.svg. Browsers keep the icon of an installed
        // app by its address, so a changed picture needs a new file name.
        icons: [
          {
            src: '/app-icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/app-icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/app-icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: [
          '**/*.{js,css,html,ico,png,svg,woff,woff2,wasm,mp3}',
        ],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        navigateFallback: 'index.html',
        // Legal pages are standalone HTML documents. Never substitute the app
        // shell for a navigation to either page.
        navigateFallbackDenylist: [
          /^\/privacy(?:\.html)?\/?$/,
          /^\/terms(?:\.html)?\/?$/,
          /^\/third-party-licenses\.txt$/,
        ],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  build: {
    // cubing.js creates its worker from a chunk URL, so Vite cannot emit a
    // worker-specific bundle. Dependency preloading is unnecessary here (the
    // PWA precaches every asset) and its browser-only helper cannot run in the
    // worker.
    modulePreload: false,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              // cubing.js instantiates its search worker from a chunk URL rather
              // than through Vite's worker pipeline. Keep the worker entry and its
              // `inside` payload as independent chunks, and keep all other cubing
              // modules together so Rolldown never merges shared worker modules
              // into the browser entry (which would execute React against a missing
              // `document` inside the worker).
              name(id) {
                if (
                  id.includes(
                    '/cubing/dist/lib/cubing/chunks/search-worker-entry.js',
                  ) ||
                  id.includes('/cubing/dist/lib/cubing/chunks/inside-')
                ) {
                  return null
                }
                return id.includes('/node_modules/cubing/') ? 'cubing' : null
              },
            },
          ],
        },
      },
    },
  },
  test: {
    // theme.test.ts reads styles/theme.css through a `?raw` import. Vitest stubs CSS
    // imports to an empty string unless CSS processing is enabled.
    css: true,
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.mjs'],
    setupFiles: ['./src/test/setup.ts'],
  },
})
