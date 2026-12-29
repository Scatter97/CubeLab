import { defineConfig, devices } from '@playwright/test'

// Tests must never play sound on the speakers. Browsers inherit these, so none
// of them can reach a Linux sound server. Pages still run their audio code.
Object.assign(process.env, {
  PULSE_SERVER: 'unix:/nonexistent',
  PIPEWIRE_REMOTE: '/nonexistent',
  ALSA_CONFIG_PATH: '/dev/null',
})

// Tests work out dates in Node and compare them with the page, so both must use
// one time zone. A browser without time zone data would otherwise fall back to UTC.
const timezoneId = 'America/Toronto'
process.env.TZ = timezoneId

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  // Keep normal development resource-conscious. A full release run can opt
  // into more parallelism explicitly with PLAYWRIGHT_WORKERS=4.
  workers: process.env.PLAYWRIGHT_WORKERS
    ? Number(process.env.PLAYWRIGHT_WORKERS)
    : 1,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    storageState: 'e2e/storage-state.json',
    timezoneId,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], launchOptions: { args: ['--mute-audio'] } },
    },
    {
      name: 'firefox',
      use: {
        ...devices['Desktop Firefox'],
        launchOptions: { firefoxUserPrefs: { 'media.volume_scale': '0.0' } },
      },
    },
    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'] },
    },
  ],
  webServer: {
    command:
      'VITE_DRIVE_MOCK=true npm run build && npm run preview -- --host 127.0.0.1 --port 4173',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
})
