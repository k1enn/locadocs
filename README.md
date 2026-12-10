# locadocs 🎀

[![Svelte 5](https://img.shields.io/badge/Svelte-5-FF3E00?logo=svelte&logoColor=white)](https://svelte.dev)
[![Vite 8](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)](https://vite.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-6-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![PWA](https://img.shields.io/badge/PWA-offline-5A0FC8?logo=pwa&logoColor=white)](https://web.dev/explore/progressive-web-apps)
[![Cloudflare Pages](https://img.shields.io/badge/Cloudflare-Pages-F38020?logo=cloudflarepages&logoColor=white)](https://pages.cloudflare.com)
[![100% local](https://img.shields.io/badge/files-never%20leave%20your%20device-f08fb1)](#locadocs-)
[![Last commit](https://img.shields.io/github/last-commit/k1enn/locadocs?color=f08fb1)](https://github.com/k1enn/locadocs/commits)
[![Stars](https://img.shields.io/github/stars/k1enn/locadocs?style=flat&color=f08fb1)](https://github.com/k1enn/locadocs/stargazers)

View and convert documents right in your browser. Your files never leave your device: there is no server, no upload and no account. Everything runs locally, and the app works offline once it has loaded.

## Features

### Convert

Pick a tool from the grid, drop your files and get the result. Each tool shows real progress.

- **PDF:** PDF to Word, PDF to images (PNG), PDF to text, merge PDFs and images, split a PDF into pages
- **Office:** Word, Excel or PowerPoint to an exact PDF (LibreOffice), Word to HTML or Markdown, Excel to CSV or JSON
- **Data:** CSV to Excel or JSON, Markdown to HTML
- **Images:** images to 1 PDF, any image to PNG, JPG, WebP or AVIF

### View

- **PDF:** zoom, rotate, reorder and delete pages, highlight, draw, add text, redact, then save
- **Office:** Word, Excel and PowerPoint
- **Text:** Markdown, CSV, TSV, JSON, XML and plain text
- **Images:** PNG, JPG, WebP, AVIF, GIF, BMP and SVG, with resize and export
- **Recent files:** kept in your browser so you can open them again
- **Print / PDF:** for formats that can be printed

## Development

You need Node 22 or newer.

```sh
npm install
npm run fetch-lo   # optional: downloads the LibreOffice engine for Exact PDF
npm run dev
```

- `npm run check` runs the type check
- `npm run build` builds into `dist/`
- `npm run preview` serves the build

Without `fetch-lo`, every tool works except Exact PDF, which tells you the engine is missing. The engine is about 83 MB. The script pins every file by sha256 and splits big files into parts under 25 MiB. Users download it only the first time they use Exact PDF, and their browser caches it after that.

### Deploy

The build targets Cloudflare Pages. `npm run build` also writes `dist/_headers`, which sets cross origin isolation (needed for the WASM threads) and a strict CSP. Run `npm run fetch-lo` before you build if you want Exact PDF in the deploy.

## Tech

- **Svelte 5 + Vite:** 1 page app, no router library, with hash links like `#convert/pdf-word`
- **PDFium** via [embedpdf](https://github.com/embedpdf/embed-pdf-viewer): the PDF viewer, editing, and the PDF to Word, image and text exports
- **pdf-lib:** merge, split, and images to PDF
- **LibreOffice WASM** ([ZetaOffice](https://zetaoffice.net)): Exact PDF, run in a hidden iframe
- **docx-preview, mammoth, turndown:** viewing and exporting Word files
- **read-excel-file, write-excel-file, papaparse:** Excel and CSV
- **pptx-renderer:** viewing PowerPoint
- **jSquash:** AVIF encoding
- **vite-plugin-pwa:** offline support

Each viewer and converter loads only when you use it, so the first page stays small.

## Licenses

All npm dependencies are open source. Check each package for its terms.

The Exact PDF engine is a ZetaOffice build of LibreOffice, fetched from the ZetaOffice CDN. LibreOffice itself is MPL 2.0, but the ZetaOffice binary on the CDN states no license terms. Check them before you ship it publicly.

The LibreOffice iframe under `/lo/` needs `'unsafe-eval'` in its CSP for its JS glue code. The rest of the app keeps the strict policy.
