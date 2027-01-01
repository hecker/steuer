import rechner from './auftrag.txt?raw'
import handy from './auftrag-handy.txt?raw'

const sauber = (text: string) => text.replaceAll('\r\n', '\n').trim()

/** Der fertige Prompt, mit dem sich jeder Agent am Rechner öffnet */
export const auftrag = sauber(rechner)
/** Am Handy läuft die Sitzung in der Cloud des Anbieters, nicht auf dem eigenen Rechner. */
export const auftragHandy = sauber(handy)
