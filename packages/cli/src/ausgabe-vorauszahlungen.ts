import { type Steuervergleichszeile, SteuernFehler, type Vorauszahlungsergebnis, alsText, tagAlsText } from "@steuern/rechenkern";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

const monat = (text: string): string => `${text.slice(5)}/${text.slice(0, 4)}`;

const LAGE: Readonly<Record<Steuervergleichszeile["lage"], string>> = { "zu-hoch": "zu hoch", "zu-niedrig": "reicht nicht", passt: "passt" };

export function vorauszahlungenText(v: Vorauszahlungsergebnis): string {
  const { ruecklage: r } = v;
  const senken = v.steuern.filter((s) => s.passendeRateCent !== null);
  return [
    `Vorauszahlungen ${v.jahr}: ${v.betrieb}, Stand ${tagAlsText(v.stand)}`,
    "Das ist eine Schätzung mit deinen Annahmen, kein Steuerbescheid.",
    ...(v.gewinn.warnung ? [v.gewinn.warnung] : []),
    "",
    r.jeMonatCent > 0
      ? `Jeden Monat zurücklegen: ${alsText(r.jeMonatCent)}, ${r.von === r.bis ? "einmal, jetzt" : `zum ersten Mal jetzt, dann am Monatsanfang bis ${monat(r.bis)}`}`
      : "Jeden Monat zurücklegen: nichts, das vorhandene Geld reicht nach dieser Schätzung",
    `Zu zahlen sind noch ${alsText(r.summeCent)}, auf der Seite liegen ${alsText(r.vorhandenCent)}.`,
    ...(r.grund ? [`So hoch ist der Betrag wegen: ${r.grund}. Bis dahin muss alles davor auch bezahlt sein.`] : []),
    ...(v.kirchensteuerFehlt ? [`Kirchensteuer fehlt in diesem Betrag.${v.kirchensteuerBeispielCent ? ` Bei 9 % wären es etwa ${alsText(v.kirchensteuerBeispielCent)} im Jahr.` : ""}`] : []),
    "",
    ...tabelle(["Steuer", "Erwartet", "Festgesetzt", "Schon gezahlt", "Danach offen", "Vorauszahlungen"], v.steuern.map((s) => [s.name, alsText(s.erwartetCent), alsText(s.festgesetztCent), alsText(s.gezahltCent), alsText(s.restCent), LAGE[s.lage]]), [1, 2, 3, 4]),
    "„Danach offen“ mit Minus heißt: Du bekommst voraussichtlich Geld zurück.",
    ...(senken.length > 0 ? [
      "", "Zu hoch. Das könntest du beantragen:",
      ...senken.map((s) => `- ${s.name}: ${alsText(s.passendeRateCent ?? 0)} je Termin${s.naechsterTermin ? `. Nächster Zahlungstag: ${tagAlsText(s.naechsterTermin)}` : ""}`),
      `Finanzamt und Gemeinde können die Vorauszahlungen für ${v.jahr} bis ${tagAlsText(v.anpassungBis)} anpassen.${senken.some((s) => s.naechsterTermin) ? " Vor dem nächsten Zahlungstag hilft dir der Antrag am meisten." : ""}`,
      "Vorlage für die Briefe: derselbe Befehl mit --schreiben",
    ] : []),
    ...(v.zahlungen.length > 0 ? ["", ...tabelle(["Zahlungstag", "Was", "Noch offen"], v.zahlungen.map((z) => [z.faellig ? `${tagAlsText(z.faellig)}${z.ueberfaellig ? " (vorbei)" : ""}` : "nach Bescheid", z.was, alsText(z.betragCent)]), [2])] : []),
    ...liste("So wird geschätzt:", v.rechenweg),
    ...liste("Hinweise:", v.hinweise),
    ...liste("Quellen:", v.quellen.map((q) => `${q.titel}: ${q.url}`)),
    ...nichtUnterstuetzt(v.nichtUnterstuetzt),
    ...SCHLUSS, "",
  ].join("\n");
}

export function briefeText(v: Vorauszahlungsergebnis): string {
  if (v.briefe.length === 0) throw new SteuernFehler("Nach deinen Angaben sind Einkommensteuer, Körperschaftsteuer und Gewerbesteuer nicht zu hoch festgesetzt. Eine Vorlage gibt es nur, um zu hohe Vorauszahlungen zu senken.");
  const strich = "-".repeat(60);
  return [
    ...(v.gewinn.warnung ? [v.gewinn.warnung] : []),
    "Vorlage, nur verwenden, wenn jeder Satz stimmt. Die eckigen Klammern füllst du selbst aus.",
    "An das Finanzamt geht es auch in „Mein ELSTER“ mit dem Formular „Antrag auf Anpassung von Vorauszahlungen“.",
    "Der Brief zur Gewerbesteuer geht an die Stelle, die dir den Gewerbesteuerbescheid geschickt hat. Kam er vom Finanzamt, schick ihn dorthin.",
    "Bis ein neuer Bescheid da ist, gelten die alten Beträge und Zahlungstage.",
    ...v.briefe.flatMap((b) => ["", strich, b.text]),
    strich, ...SCHLUSS, "",
  ].join("\n");
}
