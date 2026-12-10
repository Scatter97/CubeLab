import { defineConfig } from 'vitest/config'

/**
 * Kept so a future authorized harness can be added without touching `npm test`.
 * The old `src/validation/realProvider.validation.ts` suite was removed with the
 * merge protocol. `npm run validate:drive` now refuses to run. The manual
 * procedure is `docs/development/LIVE_DRIVE_VALIDATION.md`.
 */
export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['src/validation/**/*.validation.ts'],
    testTimeout: 120_000,
    hookTimeout: 120_000,
    fileParallelism: false,
  },
})
