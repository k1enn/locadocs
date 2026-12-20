<div align="center">

# locadocs

**View and convert documents in your browser. Private by design: no upload, no server, no account.**

[Live demo](https://locadocs.pages.dev) · [Report a bug](https://github.com/k1enn/locadocs/issues) · [Contributing](CONTRIBUTING.md)

[![Svelte 5](https://img.shields.io/badge/Svelte-5-FF3E00?logo=svelte&logoColor=white)](https://svelte.dev)
[![Vite 8](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)](https://vite.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-6-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![PWA](https://img.shields.io/badge/PWA-offline-5A0FC8?logo=pwa&logoColor=white)](https://web.dev/explore/progressive-web-apps)
[![Cloudflare Pages](https://img.shields.io/badge/Cloudflare-Pages-F38020?logo=cloudflarepages&logoColor=white)](https://pages.cloudflare.com)
[![Last commit](https://img.shields.io/github/last-commit/k1enn/locadocs?color=f08fb1)](https://github.com/k1enn/locadocs/commits)

<img src=".github/screenshots/home.png" alt="locadocs home with the file drop zone" width="880">

</div>

## Overview

locadocs is a document toolkit that runs entirely on the client. PDF, Office, data and image files are parsed, rendered and converted inside the browser with WebAssembly, so your files never leave your device. After the first load the app also works offline.

## Screenshots

<table>
  <tr>
    <td width="50%"><img src=".github/screenshots/convert.png" alt="File list with an output format per file"></td>
    <td width="50%"><img src=".github/screenshots/viewer.png" alt="PDF viewer with editing tools"></td>
  </tr>
  <tr>
    <td align="center"><sub>Files ready to convert, each with its own output format</sub></td>
    <td align="center"><sub>PDF viewer with page and markup tools</sub></td>
  </tr>
</table>

<p align="center"><img src=".github/screenshots/mobile.png" alt="locadocs on a phone" width="260"></p>

## Features

### Convert

1 page does it all. Drop your files (or choose them), pick an output format for each file, then press Convert. Results download right away, with real progress while they work. Drop 2 or more PDFs or images to merge them into 1 PDF instead. Any file in the list can also be opened in the viewer.

| Category | Tools                                                                                                   |
| -------- | ------------------------------------------------------------------------------------------------------- |
| PDF      | PDF to Word, PDF to images (PNG), PDF to text, split a PDF into 1 file per page, merge PDFs and images  |
| Office   | Word, Excel or PowerPoint to an exact PDF (LibreOffice), Word to HTML or Markdown, Excel to CSV or JSON |
| Data     | CSV to Excel or JSON, Markdown to HTML                                                                  |
| Images   | Any image to PDF, PNG, JPG, WebP or AVIF                                                                |

### View

| Format | Capabilities                                                                         |
| ------ | ------------------------------------------------------------------------------------ |
| PDF    | Zoom, rotate, reorder and delete pages, highlight, draw, add text, redact, then save |
| Office | Word, Excel and PowerPoint                                                           |
| Text   | Markdown, CSV, TSV, JSON, XML and plain text                                         |
| Images | PNG, JPG, WebP, AVIF, GIF, BMP and SVG, with resize and export                       |

Recent files are kept in your browser so you can reopen them, and printable formats can be printed or saved as PDF.

## Privacy

- All processing happens in your browser. Files are never uploaded.
- No account. The only data sent is anonymous tool usage (which tool, success, duration, file count), never file names or contents.
- Works offline once loaded, as an installable PWA.

## Getting started

Requires Node 22 or newer.

```sh
npm install
npm run fetch-lo   # optional: downloads the LibreOffice engine for Exact PDF
npm run dev
```

| Script             | Description                                   |
| ------------------ | --------------------------------------------- |
| `npm run dev`      | Start the dev server                          |
| `npm run check`    | Run the type check                            |
| `npm run build`    | Build into `dist/`                            |
| `npm run preview`  | Serve the production build                    |
| `npm run fetch-lo` | Download the LibreOffice engine for Exact PDF |

Without `fetch-lo`, every tool works except Exact PDF, which reports that the engine is missing. The engine is about 83 MB. The script pins every file by sha256 and splits large files into parts under 25 MiB. Users download it only the first time they use Exact PDF, and the browser caches it after that.

## Deployment

The build targets Cloudflare Pages. `npm run build` also writes `dist/_headers`, which sets cross origin isolation (required for WASM threads) and a strict Content Security Policy. Run `npm run fetch-lo` before building to include Exact PDF in the deploy.

## Tech stack

- **Svelte 5 + Vite:** single page app, no router library. `index.html` carries a static copy of the home page with its CSS inlined, so it paints before any script loads
- **PDFium** via [embedpdf](https://github.com/embedpdf/embed-pdf-viewer): PDF viewer, editing, and PDF to Word, image and text exports
- **pdf-lib:** merge, split, and images to PDF
- **LibreOffice WASM** ([ZetaOffice](https://zetaoffice.net)): Exact PDF, run in a hidden iframe
- **docx-preview, mammoth, turndown:** Word viewing and export
- **read-excel-file, write-excel-file, papaparse:** Excel and CSV
- **pptx-renderer:** PowerPoint viewing
- **jSquash:** AVIF encoding
- **vite-plugin-pwa:** offline support

Every viewer and converter is loaded on demand, which keeps the initial page small.

## License notes

All npm dependencies are open source. See each package for its terms.

The Exact PDF engine is a ZetaOffice build of LibreOffice, fetched from the ZetaOffice CDN. LibreOffice itself is MPL 2.0, but the ZetaOffice binary on the CDN states no license terms. Review them before shipping it publicly.

The LibreOffice iframe under `/lo/` needs `'unsafe-eval'` in its CSP for its JS glue code. The rest of the app keeps the strict policy.
