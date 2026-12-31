import { defineConfig } from 'astro/config'

export default defineConfig({
  site: 'https://steuern.dev',
  trailingSlash: 'never',
  // Behält Leerzeichen zwischen Text und Links, die im Quelltext auf einer neuen Zeile stehen.
  compressHTML: true,
  build: { format: 'file', inlineStylesheets: 'always' },
})
