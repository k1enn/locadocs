import { svelte } from '@sveltejs/vite-plugin-svelte'
import { playwright } from '@vitest/browser-playwright'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // Off by default, CI runs `npm test -- --coverage`. `include` also counts files that no test loads.
    coverage: {
      include: ['src/**/*.{ts,svelte}', 'telemetry/index.ts'],
      reportsDirectory: 'tests/.results/coverage',
      reporter: ['text', ['text', { file: 'coverage.txt' }], 'html'],
      // A floor a few points under the CI numbers, where src/lo.ts counts as 0 because its tests need the LibreOffice engine. Raise it as coverage grows.
      thresholds: { statements: 85, branches: 80, functions: 80, lines: 85 },
    },
    projects: [
      { test: { name: 'unit', environment: 'node', include: ['tests/unit/**/*.test.ts'] } },
      {
        plugins: [svelte()],
        optimizeDeps: { exclude: ['@jsquash/avif'] },
        // Same isolation as production, so AVIF threads and LibreOffice run the real path.
        server: { headers: { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' } },
        test: {
          name: 'integration',
          include: ['tests/integration/**/*.test.ts'],
          testTimeout: 30_000,
          browser: { enabled: true, headless: true, screenshotFailures: false, provider: playwright(), instances: [{ browser: 'chromium' }] },
        },
      },
    ],
  },
})
