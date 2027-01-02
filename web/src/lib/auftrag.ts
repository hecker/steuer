import rechner from './auftrag.txt?raw'
import rechnerEn from './auftrag-en.txt?raw'
import handy from './auftrag-handy.txt?raw'
import handyEn from './auftrag-handy-en.txt?raw'

const sauber = (text: string) => text.replaceAll('\r\n', '\n').trim()

/**
 * Der fertige Prompt je Sprache. Mit `rechner` öffnet sich jeder Agent am Rechner.
 * Am Handy läuft die Sitzung in der Cloud des Anbieters, nicht auf dem eigenen Rechner.
 */
export const auftraege = {
  de: { rechner: sauber(rechner), handy: sauber(handy) },
  en: { rechner: sauber(rechnerEn), handy: sauber(handyEn) },
} as const
