# AGENTS.md

Guide for coding agents and new contributors. [README.md](README.md) covers what the app does, [CONTRIBUTING.md](CONTRIBUTING.md) covers pull requests.

locadocs views and converts documents fully in the browser: Svelte 5, Vite, TypeScript, no backend for files. `telemetry/` is a separate Cloudflare Worker with its own `package.json`.

## Rules that must hold

- **Files never leave the device.** No uploads and no remote calls that touch file names or contents. Telemetry sends only tool id, success, duration and file count.
- **The first load stays small.** Import heavy libraries with `import()` inside the job or viewer that needs them. Never precache `/lo/engine`.
- **Everything is served from our own origin.** The CSP and cross origin isolation in `vite.config.ts` block CDN scripts, fonts and images. Only `/lo/` may use `'unsafe-eval'`.
- **Exported HTML has no CSP.** Clean anything from a user file that could run code, as `docxHtml` in `src/convert.ts` does with links.

## Setup

Use the Node version in `.node-version`.

```sh
npm ci
npm ci --prefix telemetry         # the Worker tests import drizzle-orm from here
npx playwright install chromium   # the integration tests run in a real browser
npm run fetch-lo                  # optional, about 83 MB: LibreOffice for Exact PDF
npm run dev
```

Before you open a pull request, run what CI runs:

```sh
npm run format:check && npm run lint && npm run check && npm test -- --coverage && npm run build
```

If you changed `telemetry/`, also run `npm run check` in that folder.

## Where things live

- `src/convert.ts`: the `jobs` list, 1 entry per convert tool. Except for merge, the first job that accepts a kind is its default in the UI, so order matters.
- `src/kind.ts`: file type detection. PDF by content, everything else by extension.
- `src/viewers/index.ts`: maps each kind to a lazy viewer module. A viewer default exports `mount(el, file)` and may return a cleanup function.
- `src/pdfconvert.ts`: PDF to Word, text and images, with PDFium. `src/pdfkit.ts`: merge and split, with pdf-lib.
- `src/imagekit.ts`: image encoding. `src/lo.ts` and `public/lo/`: LibreOffice in a hidden iframe.
- `src/Home.svelte`: file list and convert flow. `src/App.svelte`: page shell and viewer.
- `src/recent.ts`: recent files in IndexedDB. `src/telemetry.ts`: the client event queue.
- `telemetry/index.ts`: the Worker. `telemetry/schema.ts`: D1 tables.

To add a convert tool, add 1 entry to `jobs`. To add a file type, add it to `src/kind.ts` and `src/viewers/index.ts`.

## Easy to break

- `index.html` holds a static copy of the shell from `App.svelte` and `Home.svelte`. Change both together.
- LibreOffice has 1 message port, so jobs run files one after another. Do not make `each` or `exact` parallel.
- The Worker checks the exact fields of each event. Change `src/telemetry.ts` and `telemetry/index.ts` together.
- After a change to `telemetry/schema.ts`, run `npm run generate` in `telemetry/` and commit the migration. CI fails without it. The trigger in `drizzle/0001_total.sql` is written by hand.
- A `shortcut:` comment marks a known limit and says when to upgrade it.

## Tests

| Command                         | What it does                                                          |
| ------------------------------- | --------------------------------------------------------------------- |
| `npm test`                      | All tests                                                             |
| `npm test -- --coverage`        | All tests with coverage, as CI runs them. Floor in `vitest.config.ts` |
| `npx vitest run --project unit` | Unit tests only, in Node                                              |
| `npx vitest run -t MRG-26`      | 1 test by ID                                                          |
| `npm run test:json`             | All tests, and saves the result to `tests/.results/vitest.json`       |
| `npm run test:mutation`         | Stryker mutation run, saves `tests/.results/mutation.json`            |
| `npm run test:report`           | Builds `tests/test-cases.xlsx` from both results. Needs `uv`          |

### Layout

- `tests/unit/`: runs in Node. `worker.test.ts` runs the real migrations on in memory SQLite.
- `tests/integration/`: runs in headless Chromium with the same isolation headers as production. Use it for anything that needs the DOM, canvas, IndexedDB or a viewer.
- `tests/fixtures.ts`: makes the PDF, PNG, JPEG and XLSX samples in code, and `run(id, files)` runs a job. `tests/integration/pptx.ts` makes PowerPoint files. Do not commit sample documents.
- `tests/bugs.json`: every bug the tests found, with cause, severity and test IDs.

### Test names

A title has 3 parts: `ID | input or situation | expected result`. The report splits on `|`, needs a unique ID, and sorts by its number.

```ts
test('KND-22 | misleading inner extension (photo.png.txt) | last extension wins', async () => expect(await kind('photo.png.txt')).toBe('text'))
```

Take the next free number of the prefix:

- PDF: `TXT` to text, `DOC` to Word, `IMG` to images, `GLY` text cleanup, `MRG` merge, `SPL` split
- Office: `WHT` Word to HTML, `WMD` Word to Markdown, `XCS` Excel to CSV, `XJS` Excel to JSON, `EXA` Exact PDF
- Data and images: `CXL` CSV to Excel, `CJS` CSV to JSON, `MHT` Markdown to HTML, `ENC` image conversion
- App: `UI` screens, `VIW` viewers, `KND` file types, `FIL` file names, `JOB` job list, `REC` recent files, `SAV` saving
- Telemetry: `TEL` client, `WRK` Worker

### Rules

- When a test finds a bug, fix `src`. Do not change the logic of an existing test to make it pass.
- Add each bug to `tests/bugs.json`. The report stops if a red test has no bug, or if a test ID is in 2 bugs.
- Mark a known limit that stays with `test.fails`, as `TXT-39` does. The report shows it as "Known gap".
- The `EXA` tests are skipped without `npm run fetch-lo`. Run it before you change `src/lo.ts` or `public/lo/`.

### Report and mutation run

- Run `test:json`, then `test:mutation`, then `test:report`. Stryker skips the tests that were red in the last `test:json`.
- The Limits tab of `tests/test-cases.xlsx` is edited by hand and the script keeps it. Never rebuild the workbook another way. Close the file first, or the script stops.
- The mutation run leaves out Svelte files, `src/lo.ts`, `app.test.ts` and `exactpdf.test.ts`.
- `stryker.config.json` skips the `new Worker(...)` line of `src/imagekit.ts` by line number. Update the ranges when that line moves.

## Commits and releases

- Use [Conventional Commits](https://www.conventionalcommits.org), for example `fix(pdf): keep page rotation`. Release Please builds the version and `CHANGELOG.md` from them, so never edit those by hand.
- Cloudflare deploys the site and the Worker on every push to `main`. Work on a branch and open a pull request.
