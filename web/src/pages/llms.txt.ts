import { config } from '../config'
import { adresse, feste, ratgeber } from '../lib/seiten'

/** Übersicht für KI-Dienste nach https://llmstxt.org, aus denselben Angaben wie die Seiten. */
export async function GET() {
  const alle = await ratgeber()
  const zeilen = [
    `# ${config.name}`,
    '',
    `> ${feste.start.beschreibung}`,
    '',
    `Autor ist ${config.kontakt.name}. Er ist kein Steuerberater, die Texte sind keine Steuerberatung. Beispiele enthalten erfundene Zahlen. Jeder Ratgeber nennt amtliche Quellen und den Tag der letzten Prüfung.`,
    '',
    '## Ratgeber',
    '',
    ...alle.map(({ id, data }) => `- [${data.titel}](${adresse(`/ratgeber/${id}`)}): ${data.kurz} (Geprüft: ${data.geprueft})`),
    '',
    '## Weitere Seiten',
    '',
    ...[feste.fristen, feste.warum].map((s) => `- [${s.name}](${adresse(s.pfad)}): ${s.beschreibung}`),
    '',
  ]
  return new Response(zeilen.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
}
