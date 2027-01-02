const OHNE = /(<(script|style|code|pre)\b[\s\S]*?<\/\2>|<!--[\s\S]*?-->|<[^>]*>)/
const EINHEIT = /(\d(?:\s(?:Mio\.|Mrd\.|Millionen|Milliarden))?)[ \n]+(?=(?:%|€|Euro\b))/g

/** Setzt im Text einer Seite ein geschütztes Leerzeichen zwischen Zahl und %, € oder Euro. Befehle und Attribute bleiben, wie sie sind. */
export const zusammenhalten = (html: string): string => {
  // split liefert je Treffer drei Teile: Text, Tag, Name des Tags
  const teile = html.split(OHNE)
  return teile.map((teil, i) => (i % 3 === 0 ? teil.replace(EINHEIT, (_, zahl: string) => `${zahl.replace(/\s/, '\u00a0')}\u00a0`) : i % 3 === 1 ? teil : '')).join('')
}

/** Hält „E-Bilanz“ in einer Zeile. Die Zeichen bleiben gleich, damit Suche und Markdown das Wort weiter finden. Der Titel der Seite verträgt keine Tags. */
export const wortGanz = (html: string): string => {
  const teile = html.split(OHNE)
  return teile.map((teil, i) => (i % 3 === 0 ? (/^<title\b/.test(teile[i - 2] ?? '') ? teil : teil.replaceAll('E-Bilanz', '<span class="ganz">E-Bilanz</span>')) : i % 3 === 1 ? teil : '')).join('')
}
