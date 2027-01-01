import { defineConfig } from 'astro/config'
import { ADRESSE } from './src/adresse.ts'
import { alsMarkdown } from './src/lib/alsMarkdown.ts'

export default defineConfig({
  site: ADRESSE,
  trailingSlash: 'never',
  integrations: [alsMarkdown()],
  // Behält Leerzeichen zwischen Text und Links, die im Quelltext auf einer neuen Zeile stehen.
  compressHTML: true,
  build: { format: 'file', inlineStylesheets: 'always' },
  // Die Content-Security-Policy erlaubt keine Skripte im HTML, auch keine kleinen.
  vite: { build: { assetsInlineLimit: 0 } },
})
