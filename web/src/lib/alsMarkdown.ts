import type { AstroIntegration } from 'astro'
import { existsSync, globSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import Turndown from 'turndown'
import { texte, type Sprache } from './texte.ts'

const sprache = (e: Node) => texte[(e as Element).closest('[data-sprache]')!.getAttribute('data-sprache') as Sprache].markdown

const wandler: Turndown = new Turndown({ headingStyle: 'atx', bulletListMarker: '-', codeBlockStyle: 'fenced', emDelimiter: '*' })
  // Bedienelemente, Zeichnungen und Navigation haben im Text keinen Nutzen.
  .remove(['script', 'style', 'noscript', 'canvas', 'button'])
  .addRule('ohne', {
    filter: (e) => e.nodeName === 'svg' || e.nodeName === 'SVG' || e.hasAttribute('hidden') || e.matches('nav, .uebersicht, .karikatur, .start, [role=status]'),
    replacement: () => '',
  })
  .addRule('tabelle', {
    filter: 'table',
    replacement: (_, tabelle) => {
      const zeilen = Array.from((tabelle as HTMLTableElement).querySelectorAll('tr')).map((z) =>
        Array.from(z.querySelectorAll('th, td')).map((f) => wandler.turndown(f.innerHTML).replace(/\s*\n\s*/g, ' ').replaceAll('|', '\\|')),
      )
      const [kopf = [], ...rest] = zeilen
      return `\n\n${[kopf, kopf.map(() => '---'), ...rest].map((z) => `| ${z.join(' | ')} |`).join('\n')}\n\n`
    },
  })
  .addRule('bild', { filter: 'img', replacement: (_, e) => ((e as HTMLImageElement).alt ? `Bild: ${(e as HTMLImageElement).alt}` : '') })
  // Übersichten: jeder Eintrag als eigener Abschnitt statt als Überschrift in einer Aufzählung
  .addRule('eintrag', { filter: (e) => e.parentElement?.className === 'liste', replacement: (text) => `\n\n${text.trim()}\n\n` })
  // Die Knöpfe zu den KI-Agenten öffnen Programme auf dem Rechner. Im Text steht dafür der Prompt selbst.
  .addRule('auftrag', {
    filter: (e) => e.classList.contains('auftrag'),
    replacement: (_, e) =>
      `\n\n${sprache(e).prompt}\n\n\`\`\`text\n${Array.from((e as HTMLElement).querySelectorAll('[data-auftrag] p')).map((z) => z.textContent).join('\n')}\n\`\`\`\n\n${(e as HTMLElement).querySelector('p.handy')!.textContent!.trim().replace(/\s+/g, ' ')}\n\n`,
  })
  .addRule('begriff', { filter: 'dt', replacement: (text) => `\n\n**${text.trim()}**\n\n` })

export function markdown(html: string): string {
  const adresse = /<link rel="canonical" href="([^"]+)"/.exec(html)![1]!
  const lang = /<html lang="(\w+)"/.exec(html)![1] as Sprache
  const inhalt = /<main[^>]*>([\s\S]*)<\/main>/.exec(html)![1]!.replace(/&shy;|\u00ad/g, '').replace(/<span class="ganz">([^<]*)<\/span>/g, '$1').replace(/\s*<br[^>]*>\s*/g, ' ').replace(/href="(?=[/#])/g, (_, stelle, ganz) => (ganz[stelle + 6] === '#' ? `href="${adresse}` : `href="${new URL(adresse).origin}`))
  const text = wandler.turndown(`<div data-sprache="${lang}">${inhalt}</div>`).replace(/^(-|\d+\.) {2,}/gm, '$1 ').replace(/^[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim()
  return `${text.replace(/^# .*$/m, (titel: string) => `${titel}\n\n${texte[lang].markdown.seite}: ${adresse}`)}\n`
}

/** Legt nach dem Bauen neben jede Seite für Suchmaschinen denselben Text als Markdown. Vorlagen bringen ihre Datei selbst mit. */
export const alsMarkdown = (): AstroIntegration => ({
  name: 'als-markdown',
  hooks: {
    'astro:build:done': ({ dir }) => {
      const wurzel = fileURLToPath(dir)
      for (const datei of globSync('**/*.html', { cwd: wurzel })) {
        const html = readFileSync(wurzel + datei, 'utf8')
        const ziel = wurzel + datei.replace(/\.html$/, '.md')
        if (html.includes('rel="canonical"') && !existsSync(ziel)) writeFileSync(ziel, markdown(html))
      }
    },
  },
})
