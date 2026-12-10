import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig, type Connect } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// One source for dev, preview and Cloudflare Pages. Isolation forces every engine onto our own origin.
const headers = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
}
const csp =
  "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self' blob: data:; connect-src 'self' blob: data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"
// LibreOffice's Embind glue builds functions with eval; only its own iframe and threads under /lo/ get it.
const loCsp = csp.replace("'wasm-unsafe-eval'", "'wasm-unsafe-eval' 'unsafe-eval'").replace("frame-ancestors 'none'", "frame-ancestors 'self'")
const cspFor: Connect.NextHandleFunction = (req, res, next) => {
  res.setHeader('Content-Security-Policy', req.url?.startsWith('/lo/') ? loCsp : csp)
  next()
}
const lines = (h: Record<string, string>) => Object.entries(h).map(([k, v]) => `  ${k}: ${v}`).join('\n')
// Live origin, e.g. https://locadocs.pages.dev. Set SITE_URL in Cloudflare Pages env once deployed; empty skips URL tags and sitemap.
const site = process.env.SITE_URL?.replace(/\/$/, '') ?? ''

export default defineConfig({
  plugins: [
    svelte(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: false,
      workbox: {
        // Precache only the shell; viewer chunks and .wasm are cached on first use.
        globPatterns: ['index.html', 'assets/index-*.{js,css}'],
        // The Exact PDF iframe must get its own page and CSP, not the app shell.
        navigateFallbackDenylist: [/^\/lo\//],
        runtimeCaching: [
          { urlPattern: ({ url }) => url.pathname.startsWith('/assets/'), handler: 'CacheFirst', options: { cacheName: 'engines' } },
          // Engine files sit under a versioned folder, so they never change in place.
          { urlPattern: ({ url }) => url.pathname.startsWith('/lo/engine/'), handler: 'CacheFirst', options: { cacheName: 'lo-engine' } },
          { urlPattern: ({ url }) => url.pathname.startsWith('/lo/'), handler: 'StaleWhileRevalidate', options: { cacheName: 'lo' } },
        ],
      },
    }),
    {
      name: 'csp',
      configureServer: (s) => void s.middlewares.use(cspFor),
      configurePreviewServer: (s) => void s.middlewares.use(cspFor),
    },
    {
      name: 'cloudflare-headers',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: '_headers',
          source: `/*\n${lines({ ...headers, 'Content-Security-Policy': csp })}\n/lo/*\n  ! Content-Security-Policy\n  Content-Security-Policy: ${loCsp}\n/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n/lo/engine/*\n  Cache-Control: public, max-age=31536000, immutable\n`,
        })
      },
    },
    {
      name: 'seo',
      transformIndexHtml: () =>
        site
          ? [
              { tag: 'link', attrs: { rel: 'canonical', href: `${site}/` }, injectTo: 'head' },
              { tag: 'meta', attrs: { property: 'og:url', content: `${site}/` }, injectTo: 'head' },
            ]
          : [],
      generateBundle() {
        // A top level 404.html turns off the Cloudflare Pages SPA fallback, so missing files like /.well-known/ard.json 404 instead of serving index.html.
        this.emitFile({ type: 'asset', fileName: '404.html', source: '<!doctype html><html lang="en"><meta charset="utf-8"><title>Not found · locadocs</title><main><h1>Page not found</h1><p><a href="/">Open locadocs</a></p></main></html>\n' })
        this.emitFile({ type: 'asset', fileName: 'robots.txt', source: `User-agent: *\nAllow: /\n${site ? `Sitemap: ${site}/sitemap.xml\n` : ''}` })
        if (site)
          this.emitFile({
            type: 'asset',
            fileName: 'sitemap.xml',
            source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${site}/</loc></url></urlset>\n`,
          })
      },
    },
  ],
  // Routing is hash only; no index.html fallback, same as Pages with 404.html.
  appType: 'mpa',
  // jSquash finds its .wasm and pthread worker via new URL(..., import.meta.url), which prebundling would break.
  optimizeDeps: { exclude: ['@jsquash/avif'] },
  worker: { format: 'es' },
  server: { headers },
  preview: { headers },
})
