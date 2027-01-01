import { defineCollection } from 'astro:content'
import { glob } from 'astro/loaders'
import { z } from 'astro/zod'
import { LAGEN } from './lib/lagen'

const tag = z.iso.date()

const ratgeber = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/ratgeber' }),
  schema: z.object({
    /** Überschrift auf der Seite und im Vorschaubild */
    titel: z.string().max(80),
    /** Titel im Suchergebnis, ohne „| steuern.dev“ */
    suchtitel: z.string().max(60),
    beschreibung: z.string().min(80).max(165),
    /** Die Antwort in zwei bis vier Sätzen. Steht oben auf der Seite und in der llms.txt. */
    kurz: z.string(),
    reihe: z.number(),
    veroeffentlicht: tag,
    /** Nur ändern, wenn sich der Inhalt ändert. Steht in der Sitemap und in den strukturierten Daten. */
    geaendert: tag,
    /** Tag, an dem alle Quellen zuletzt geöffnet und verglichen wurden */
    geprueft: tag,
    /** Lebenslagen aus src/lib/lagen.ts. Die erste ordnet den Artikel in der Übersicht und in den Brotkrumen ein. */
    lage: z.array(z.enum(LAGEN)).min(1),
    /** Zwei bis vier Themen. Daraus entsteht „Weiterlesen“, siehe src/lib/verwandt.ts. Vorhandene wiederverwenden. */
    stichworte: z.array(z.string().regex(/^[a-z0-9-]+$/)).min(2).max(4),
    quellen: z.array(z.object({ text: z.string(), url: z.url() })).min(1),
  }),
})

export const collections = { ratgeber }
