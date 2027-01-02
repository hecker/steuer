import { type Dokumentblock, type Einreichung, SteuernFehler, alsText, tagAlsText } from "@steuern/rechenkern";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

/** Steht bei --rtf getrennt von der Datei. */
export const RTF_HINWEIS: readonly string[] = [
  "Das ist die Datei zum Hochladen beim Unternehmensregister. Öffne sie vorher und prüf jede Zeile. Mit dem Unternehmensregister ausprobiert ist sie noch nicht.",
  "Dieses Programm lädt nichts hoch. Das machst du selbst auf www.publikations-plattform.de.",
];

const blockText = (b: Dokumentblock): string[] => {
  if (b.art !== "tabelle") return b.art === "absatz" ? [b.text] : ["", b.text];
  const [kopf = { zellen: [] }, ...rest] = b.zeilen;
  return ["", ...tabelle(kopf.zellen, rest.map((z) => z.zellen), b.betraege ? kopf.zellen.slice(1).map((_, i) => i + 1) : [])];
};

export function offenlegungsmappeText(e: Einreichung): string {
  const { kosten: k } = e;
  const strich = "-".repeat(60);
  return [
    `Jahresabschluss ${e.jahr} für das Unternehmensregister: ${e.firma}`,
    "",
    e.weg === "hinterlegen" ? "Weg: hinterlegen. Andere bekommen eine Kopie nur auf Antrag." : "Weg: veröffentlichen. Jeder kann die Unterlagen lesen.",
    `Eingereicht wird: ${e.umfang === "bilanz" ? "die Bilanz mit den Angaben darunter" : "Bilanz und Anhang"}`,
    ...e.gruende.map((g) => `- ${g}`),
    "", `Frist: ${e.frist.text}`,
    ...liste("Die Datei zum Hochladen gibt es erst danach:", e.fehltNoch),
    "", strich, ...e.dokument.flatMap(blockText), "", strich,
    ...liste("Kosten:", [
      `Gebühr für die Einstellung: ${alsText(k.gebuehrCent)}${e.groessenklasse === "nicht-eindeutig" ? ", bei einer Kleinstgesellschaft weniger" : ""}`,
      `Jahresgebühr des Registers: ${alsText(k.jahresgebuehrCent)}`,
      `Umwandlung der RTF-Datei, geschätzt: ${alsText(k.umwandlungOhneUmsatzsteuerCent)} plus Umsatzsteuer, bei ${k.zeichen} Zeichen. Mit dem Formular im Browser entfällt das`,
      `Einmalige Identifizierung: ${alsText(k.identifizierungCent.ausweis)} mit Online-Ausweis, ${alsText(k.identifizierungCent.video)} per Video`,
    ]),
    "", "So geht es weiter:", ...e.schritte.map((s, i) => `${i + 1}. ${s}`),
    ...liste("Hinweise:", e.hinweise),
    ...liste("Nicht amtlich belegt:", e.offeneRechtsfragen),
    ...liste("Quellen:", e.quellen.map((q) => `${q.titel}: ${q.url}`)),
    ...nichtUnterstuetzt(e.nichtUnterstuetzt),
    ...SCHLUSS, "",
  ].join("\n");
}

export function protokollAusgabe(e: Einreichung): string {
  if (e.protokoll === null) throw new SteuernFehler("Für die Vorlage fehlt der Abschnitt „beschluss“ in der Offenlegungsdatei. Er steht in docs/offenlegungsdatei.md.");
  const strich = "-".repeat(60);
  return [
    "Vorlage, nur verwenden, wenn jeder Satz stimmt und der Gesellschaftsvertrag nichts anderes sagt. Die eckigen Klammern füllst du selbst aus.",
    `Der Beschluss muss spätestens am ${tagAlsText(e.feststellungBis)} gefasst sein. Ein einziger Gesellschafter schreibt ihn sofort danach auf und unterschreibt (§ 48 Abs. 3 GmbHG).`,
    "Das Protokoll geht nicht an das Unternehmensregister. Heb es mit dem Abschluss auf.",
    "", strich, e.protokoll, strich, ...SCHLUSS, "",
  ].join("\n");
}
