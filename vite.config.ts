import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig, type Connect } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// One source for dev, preview and Cloudflare Pages. Isolation forces every engine onto our own origin.
const headers = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
  'Strict-Transport-Security': 'max-age=86400',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
}
// Telemetry worker URL, e.g. https://locadocs-t.<you>.workers.dev. Set VITE_T_URL in Cloudflare Pages env; empty turns telemetry off.
const tOrigin = process.env.VITE_T_URL ? ` ${new URL(process.env.VITE_T_URL).origin}` : ''
const csp =
  "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self' blob: data:; connect-src 'self'" +
  tOrigin +
  " blob: data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"
// Observe Trusted Types violations before enforcing the directive and potentially breaking sinks.
const cspReportOnly = `${csp}; require-trusted-types-for 'script'`
// LibreOffice's Embind glue builds functions with eval; only its own iframe and threads under /lo/ get it.
const loCsp = csp.replace("'wasm-unsafe-eval'", "'wasm-unsafe-eval' 'unsafe-eval'").replace("frame-ancestors 'none'", "frame-ancestors 'self'")
const cspFor: Connect.NextHandleFunction = (req, res, next) => {
  res.setHeader('Content-Security-Policy', req.url?.startsWith('/lo/') ? loCsp : csp)
  res.setHeader('Content-Security-Policy-Report-Only', cspReportOnly)
  next()
}
const lines = (h: Record<string, string>) =>
  Object.entries(h)
    .map(([k, v]) => `  ${k}: ${v}`)
    .join('\n')
// Live origin, e.g. https://locadocs.pages.dev. Set SITE_URL in Cloudflare Pages env once deployed; empty skips URL tags and sitemap.
const site = process.env.SITE_URL?.replace(/\/$/, '') ?? ''

export default defineConfig({
  plugins: [
    svelte(),
    VitePWA({
      registerType: 'autoUpdate',
      // main.ts registers the worker: the injected <script src=registerSW.js> blocked every paint for 1 round trip
      injectRegister: false,
      manifest: false,
      workbox: {
        // Precache only the shell; viewer chunks and .wasm are cached on first use.
        // The CSS ships inside index.html; favicon.svg draws the static shell's strawberries.
        globPatterns: ['index.html', 'favicon.svg', 'assets/index-*.js'],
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
      // Inline the shell CSS, so the static shell in index.html paints with the HTML alone: 1 round trip, no script.
      name: 'inline-css',
      transformIndexHtml: {
        order: 'post',
        handler: (html, ctx) => {
          for (const [name, a] of Object.entries(ctx.bundle ?? {}))
            if (a.type === 'asset' && /^assets\/index-.*\.css$/.test(name))
              html = html.replace(new RegExp(`<link rel="stylesheet"[^>]*href="/${name}"[^>]*>`), () => `<style>${a.source}</style>`)
          return html
        },
      },
    },
    {
      // Preloading starts the 2 shell fonts with the HTML instead of after layout, so the fallback font shows for less time.
      name: 'preload-fonts',
      transformIndexHtml: (_, ctx) =>
        Object.keys(ctx.bundle ?? {})
          .filter((f) => /zen-maru-gothic-latin-(400|700)-normal.*\.woff2$/.test(f))
          .map((f) => ({
            tag: 'link',
            attrs: { rel: 'preload', as: 'font', type: 'font/woff2', href: `/${f}`, crossorigin: true },
            injectTo: 'head' as const,
          })),
    },
    {
      // Starts the footer's run count with the HTML instead of after the script; telemetry.ts then reuses the response.
      name: 'preload-count',
      transformIndexHtml: () =>
        process.env.VITE_T_URL
          ? [{ tag: 'link', attrs: { rel: 'preload', as: 'fetch', href: process.env.VITE_T_URL, crossorigin: true }, injectTo: 'head' }]
          : [],
    },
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
          source: `/*\n${lines({ ...headers, 'Content-Security-Policy': csp, 'Content-Security-Policy-Report-Only': cspReportOnly })}\n/lo/*\n  ! Content-Security-Policy\n  Content-Security-Policy: ${loCsp}\n/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n/lo/engine/*\n  Cache-Control: public, max-age=31536000, immutable\n`,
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
        this.emitFile({
          type: 'asset',
          fileName: '404.html',
          source:
            '<!doctype html><html lang="en"><meta charset="utf-8"><title>Not found · locadocs</title><main><h1>Page not found</h1><p><a href="/">Open locadocs</a></p></main></html>\n',
        })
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
