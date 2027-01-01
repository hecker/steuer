import { type Ausschuettungsergebnis, type Gesellschaftersteuer, type Privatweg, SteuernFehler, alsText, tagAlsText } from "@steuern/rechenkern";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

const WEGE: Readonly<Record<Privatweg["weg"], string>> = { abgeltung: "Fester Satz von 25 %", guenstigerpruefung: "Günstigerprüfung", teileinkuenfte: "Teileinkünfteverfahren" };
const STRICH = "-".repeat(60);

function vergleich(wege: readonly Privatweg[]): string[] {
  return [
    "", "Privater Vergleich mit deinen Angaben, Einkommensteuer und Soli auf die Ausschüttung:", "",
    ...tabelle(["Weg", "Zählt", "Steuer", "Zurück"], wege.map((w) => [WEGE[w.weg], alsText(w.zaehltCent), w.gehtNicht ? "gilt hier nicht" : alsText(w.steuerCent), w.gehtNicht ? "" : alsText(w.erstattungCent)]), [1, 2, 3]),
    ...wege.flatMap((w) => (w.gehtNicht ? [`- ${WEGE[w.weg]}: ${w.gehtNicht}`] : [])),
    "„Zurück“ ist die einbehaltene Steuer minus diese Steuer. Mit Minus ist es eine Nachzahlung.",
  ];
}

const person = (g: Gesellschaftersteuer): string[] => [...liste(`${g.name}, ${g.anteilProzent} % Anteil:`, g.folgen), ...(g.vergleich ? vergleich(g.vergleich) : [])];

export function ausschuettungText(e: Ausschuettungsergebnis): string {
  const { anmeldung: a, einlagekonto: k } = e;
  return [
    `Ausschüttung ${tagAlsText(e.auszahlungAm)}: ${e.firma}`,
    "",
    `Ausschüttung vor Steuern: ${alsText(e.betragCent)}`,
    `An das Finanzamt: ${alsText(a.zuZahlenCent)}, anzumelden und zu zahlen bis ${tagAlsText(a.faelligAm)}`,
    "",
    ...tabelle(
      ["Gesellschafter", "Vor Steuern", "Kapitalertragsteuer", "Soli", "Kirchensteuer", "Auszahlung"],
      e.gesellschafter.map((g) => [g.name, ...[g.bruttoCent, g.kapitalertragsteuerCent, g.solidaritaetszuschlagCent, g.kirchensteuerCent, g.auszahlungCent].map(alsText)]),
      [1, 2, 3, 4, 5],
    ),
    "", "Anmeldung in „Mein ELSTER“:", "",
    ...tabelle(["Zeile", "Was", "Eintrag"], a.eintragungen.map((z) => [z.zeile, z.text, z.eingabe]), [2]),
    ...liste("Steuer, mit der du das Ergebnis im Formular vergleichst:", [
      `Kapitalertragsteuer: ${alsText(a.abzufuehrendeKapitalertragsteuerCent)}, abgerundet auf volle Euro`,
      `Soli: ${alsText(a.solidaritaetszuschlagCent)}`,
      ...(a.kirchensteuerCent === 0 ? [] : [`Kirchensteuer: ${alsText(a.kirchensteuerCent)}`]),
      `Zusammen: ${alsText(a.zuZahlenCent)}`,
    ]),
    ...liste("Woher das Geld steuerlich kommt (§ 27 KStG):", [
      `Gewinn am Ende des Vorjahres: ${alsText(k.ausschuettbarerGewinnCent)}`,
      k.verwendetCent === 0 ? "Rückzahlung von Einlagen: nichts, der Gewinn reicht" : `Rückzahlung von Einlagen: ${alsText(k.verwendetCent)}`,
      `Einlagekonto danach: ${alsText(k.bestandDanachCent)}`,
    ]),
    "", `Vortrag auf neue Rechnung nach dem Beschluss: ${alsText(e.neuerVortragCent)}`,
    "", "So geht es weiter:", ...e.schritte.map((s, i) => `${i + 1}. ${s}`),
    "", "Was die Gesellschafter bei ihrer eigenen Steuer beachten:", ...(e.privateFolgen.length > 0 ? liste("Für alle, die privat beteiligt sind:", e.privateFolgen) : []), ...e.gesellschafter.flatMap(person),
    ...liste("Hinweise:", e.hinweise),
    ...liste("Nicht amtlich belegt:", e.offen),
    ...liste("Quellen:", e.quellen.map((q) => `${q.titel}: ${q.url}`)),
    ...nichtUnterstuetzt(e.nichtUnterstuetzt),
    ...SCHLUSS, "",
  ].join("\n");
}

export function beschlussAusgabe(e: Ausschuettungsergebnis): string {
  return [
    "Vorlage, nur verwenden, wenn jeder Satz stimmt und der Gesellschaftsvertrag nichts anderes sagt. Die eckigen Klammern füllst du selbst aus.",
    "Ein einziger Gesellschafter schreibt den Beschluss sofort danach auf und unterschreibt (§ 48 Abs. 3 GmbHG). Datier nichts zurück.",
    "", STRICH, e.protokoll, STRICH, ...SCHLUSS, "",
  ].join("\n");
}

export function bescheinigungAusgabe(e: Ausschuettungsergebnis): string {
  if (e.bescheinigungen === null) throw new SteuernFehler(["Die Steuerbescheinigung gibt es noch nicht:", ...e.bescheinigungFehlt]);
  return [
    "Steuerbescheinigung nach dem amtlichen Muster II. Prüf jede Zahl, und gib sie erst aus, wenn die Steuer angemeldet ist. Ändere Text und Reihenfolge nicht, sie sind vorgeschrieben.",
    ...e.bescheinigungen.flatMap((b) => ["", STRICH, b.text, STRICH]),
    ...SCHLUSS, "",
  ].join("\n");
}
