import { belege } from './belege.ts'
import { beschluesse } from './beschluss.ts'
import type { Vorlage } from './modell.ts'
import { nutzungsnachweise } from './nutzung.ts'
import { quellen, type QuelleId } from './quellen.ts'
import { rechnungen } from './rechnungen.ts'

export const vorlagen: Vorlage[] = [...rechnungen, ...belege, ...nutzungsnachweise, ...beschluesse]

/** Wortgleich in LICENSE-VORLAGEN.md und README.md. Gilt nur für die Vorlagen, für alles andere im Repo gilt LICENSE.md. */
export const nutzung =
  'Du darfst die Vorlagen kostenlos für dich, deinen Betrieb und deine Kunden ausfüllen, anpassen und verwenden, auch geschäftlich. Ausgefüllte Dokumente gehören dir und dürfen weitergegeben werden. Nicht erlaubt ist, die leeren Vorlagen oder die Sammlung zu verkaufen oder als eigenes Vorlagenangebot zu veröffentlichen.'

export const hinweis = 'Allgemeines Muster, keine Rechts- oder Steuerberatung. Ob es für deinen Fall passt, prüfst du selbst.'

/** Alle Quellen einer Vorlage, in der Reihenfolge, in der sie vorkommen */
export function quellenVon(v: Vorlage) {
  const ids = [...v.pflicht, ...v.freiwillig, ...(v.eRechnung ?? []), ...v.fehler].flatMap((a) => a.stellen.map(([, id]) => id))
  return [...new Set<QuelleId>([...ids, ...(v.weitereQuellen ?? [])])].map((id) => quellen[id])
}

export type Format = 'docx' | 'xlsx' | 'md' | 'pdf'

/** Feste Adressen. Wer sie ändert, bricht Verweise in Skills und llms.txt. */
export const dateien = (v: Vorlage): { format: Format; name: string; pfad: string; text: string }[] =>
  [
    ...(v.word ? [{ format: 'docx' as const, name: v.slug, text: 'Word' }] : []),
    ...(v.excel ? [{ format: 'xlsx' as const, name: v.slug, text: 'Excel' }] : []),
    { format: 'md' as const, name: v.slug, text: 'Markdown' },
    { format: 'pdf' as const, name: `${v.slug}-beispiel`, text: 'Beispiel als PDF' },
  ].map((d) => ({ ...d, pfad: `/vorlagen/${d.name}.${d.format}` }))
