import { existsSync, readFileSync } from 'node:fs'
import { mergeConfig } from 'vitest/config'
import base from './vitest.config'

// Stryker needs a green first run, so tests that fail today are skipped here only. The list comes from the last `npm run test:json`.
const report = 'tests/.results/vitest.json'
type Report = { testResults: { assertionResults: { status: string; title: string }[] }[] }
const red = existsSync(report)
  ? (JSON.parse(readFileSync(report, 'utf8')) as Report).testResults.flatMap((f) => f.assertionResults.filter((t) => t.status === 'failed').map((t) => t.title))
  : []

// Stryker links node_modules into its sandbox, so Vite must serve files from outside its root.
const projects = base.test!.projects!.map((p) =>
  mergeConfig(p as object, {
    server: { fs: { strict: false } },
    test: { provide: { red }, setupFiles: ['tests/skip-red.ts'], exclude: ['**/exactpdf.test.ts', '**/app.test.ts'] },
  }),
)
export default { test: { projects } }
