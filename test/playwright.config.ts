import { defineConfig, devices } from '@playwright/test'

// Firefox can't load an unpacked extension under Playwright, so the popup page
// is served from disk by a route in lib/popup.ts with a fake `browser` API.
export default defineConfig({
  testDir: './ui',
  fullyParallel: true,
  timeout: 15_000,
  expect: { timeout: 3_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  projects: [
    {
      name: 'firefox',
      use: {
        ...devices['Desktop Firefox'],
        // The popup's own size, so layout checks see what the toolbar popup shows.
        viewport: { width: 380, height: 580 },
        actionTimeout: 3_000,
        screenshot: 'only-on-failure',
      },
    },
  ],
})
