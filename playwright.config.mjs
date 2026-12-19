import { defineConfig } from '@playwright/test'
const local = process.env.TENNIS_TEST_LIBRARY === 'local'
const demoURL = 'http://127.0.0.1:4175'

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.mjs',
  workers: 1,
  webServer: local
    ? undefined
    : {
        command: 'npm run demo',
        url: demoURL + '/api/library',
        reuseExistingServer: false,
        gracefulShutdown: { signal: 'SIGINT', timeout: 5000 },
      },
  use: {
    baseURL: local ? 'http://127.0.0.1:4173' : demoURL,
    channel: 'chrome',
    viewport: { width: 1440, height: 900 },
    headless: true,
  },
  reporter: 'list',
})
