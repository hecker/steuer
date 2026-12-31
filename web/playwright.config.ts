import { defineConfig, devices } from '@playwright/test'

/** Prüft die fertig gebaute Seite aus dist/. Mit LANG_FAELLE=1 laufen die langen Fälle. */
const port = Number(process.env.PORT ?? 4329)
const handy = { viewport: { width: 390, height: 844 }, hasTouch: true }

export default defineConfig({
  testDir: 'test',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  timeout: process.env.LANG_FAELLE ? 150_000 : 60_000,
  reporter: 'list',
  use: { baseURL: `http://localhost:${port}` },
  webServer: {
    command: `pnpm astro preview --ignore-lock --port ${port}`,
    port,
    reuseExistingServer: false,
  },
  projects: [
    { name: 'chromium-computer', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'webkit-computer', use: { ...devices['Desktop Safari'], viewport: { width: 1440, height: 900 } } },
    { name: 'firefox-computer', use: { ...devices['Desktop Firefox'], viewport: { width: 1440, height: 900 } } },
    { name: 'chromium-handy', use: { ...devices['Pixel 7'], ...handy } },
    { name: 'webkit-handy', use: { ...devices['iPhone 15'], ...handy } },
    // Firefox kennt in Playwright kein isMobile, nur Größe und Berührung
    { name: 'firefox-handy', use: { ...devices['Desktop Firefox'], ...handy } },
  ],
})
