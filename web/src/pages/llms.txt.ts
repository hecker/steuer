import { config } from '../config'
import { auftraege } from '../lib/auftrag'
import { adresse, feste, gruppen } from '../lib/seiten'
import { vorlagen } from '../lib/vorlagen'
import { STAND } from '../lib/vorlagen/modell'

/** Übersicht für KI-Dienste nach https://llmstxt.org, aus denselben Angaben wie die Seiten. */
export async function GET() {
  const zeilen = [
    `# ${config.name}`,
    '',
    `> ${feste.start.beschreibung}`,
    '',
    `Autor ist ${config.kontakt.name}. Er ist kein Steuerberater, die Texte sind keine Steuerberatung. Beispiele enthalten erfundene Zahlen. Jeder Ratgeber nennt amtliche Quellen und den Tag der letzten Prüfung.`,
    '',
    '## Mit einem KI-Agenten einrichten',
    '',
    'Der Agent muss Dateien lesen und Befehle ausführen dürfen. Diesen Prompt gibt ihm der Nutzer:',
    '',
    '```text',
    auftraege.de.rechner,
    '```',
    '',
    'Jede Seite gibt es auch als reinen Markdown-Text: an die Adresse „.md“ anhängen, bei der Startseite `/index.md`. Die Links unten führen dorthin.',
    '',
    ...(await gruppen())
      .filter(({ zuerst }) => zuerst.length > 0)
      .flatMap(({ name, zuerst }) => [
        `## Ratgeber: ${name}`,
        '',
        ...zuerst.map(({ id, data }) => `- [${data.titel}](${adresse(`/ratgeber/${id}.md`)}): ${data.kurz} (Geprüft: ${data.geprueft})`),
        '',
      ]),
    '## Vorlagen',
    '',
    `Zum Ausfüllen, je Datei mit Pflichtangaben, Beispiel und amtlichen Quellen. Rechtsstand ${STAND}. Übersicht: ${adresse(feste.vorlagen.pfad)}`,
    '',
    ...vorlagen.map((v) => `- [${v.name}](${adresse(`/vorlagen/${v.slug}.md`)}): ${v.kurz}`),
    '',
    '## Weitere Seiten',
    '',
    ...[feste.fristen, feste.warum, feste.design, feste.en].map((s) => `- [${s.name}](${adresse(`${s.pfad}.md`)}): ${s.beschreibung}`),
    '',
  ]
  return new Response(zeilen.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
}
