import { readFileSync } from 'node:fs'

/** DESIGN.md aus dem Hauptordner, unverändert. Ersetzt zugleich die Markdown-Fassung von /design. */
export const GET = () => new Response(readFileSync('../DESIGN.md'), { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } })
