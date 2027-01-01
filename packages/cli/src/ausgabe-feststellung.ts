import { type Anteilswerte, type Feststellung, alsText, tagAlsText } from "@steuern/rechenkern";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

const ARTEN = { gewerblich: "Gewinn aus Gewerbebetrieb", freiberuflich: "Gewinn aus freiberuflicher Arbeit", vermietung: "Überschuss aus Vermietung" } as const;

export function feststellungText(f: Feststellung): string {
  const { abgabe } = f;
  const vermietung = f.einkunftsart === "vermietung";
  const offen = f.eintragungen.some((e) => e.zeile === null);
  const spalten = ([
    ["Vorabgewinn", (b) => b.vorabgewinnCent],
    ["Anteil am Rest", (b) => b.anteilCent],
    ["Vergütung", (b) => b.verguetungCent],
    ["Eigene Kosten", (b) => 0 - b.eigeneKostenCent],
  ] as [string, (b: Anteilswerte) => number][]).filter(([titel, wert]) => titel === "Anteil am Rest" || f.beteiligte.some((b) => wert(b) !== 0))
    .map(([titel, wert]) => [titel === "Anteil am Rest" && f.ergebnisCent === f.verteiltCent ? (vermietung ? "Anteil am Überschuss" : "Anteil am Gewinn") : titel, wert] as const);
  const kopf = ["Person", "Anteil", ...spalten.map(([t]) => t), "Einkünfte"];
  const zeilen = f.beteiligte.map((b) => [b.name, b.anteil, ...spalten.map(([, wert]) => alsText(wert(b))), alsText(b.einkuenfteCent)]);
  const summen = ["Zusammen", "", ...spalten.map(([, wert]) => alsText(f.beteiligte.reduce((s, b) => s + wert(b), 0))), alsText(f.summeCent)];
  const steuer = f.gewerbesteuer;
  return [
    `Gemeinsame Einkünfte ${f.jahr}: ${f.name}`,
    "",
    `${ARTEN[f.einkunftsart]}: ${alsText(f.ergebnisCent)}`,
    "",
    ...tabelle(kopf, [...zeilen, summen], kopf.map((_, i) => i).slice(1)),
    "„Einkünfte“ ist die Zahl für die Einkommensteuer der Person.",
    ...(steuer ? ["", ...tabelle([`Gewerbesteuer der GbR${steuer.geschaetzt ? ", geschätzt" : ""}`, "Messbetrag", "Gewerbesteuer"], [
      ...f.beteiligte.map((b) => [`Anteil ${b.name}`, alsText(b.messbetragCent ?? 0), alsText(b.gewerbesteuerCent ?? 0)]),
      ["GbR", alsText(steuer.messbetragCent), alsText(steuer.zuZahlenCent)],
    ], [1, 2]), "Die Anteile zählen bei der Einkommensteuer als Ermäßigung (§ 35 EStG). Zahlen muss die GbR."] : []),
    "",
    f.pflicht ? `Feststellungserklärung abgeben: ja, bis ${tagAlsText(abgabe.frist)} (ohne Steuerberatung)` : `Feststellungserklärung: oft nicht nötig, das entscheidet das Finanzamt. Wenn doch: bis ${tagAlsText(abgabe.frist)} (ohne Steuerberatung)`,
    `- ${abgabe.wer}`, `- ${abgabe.wie}`, `- ${abgabe.finanzamt}`,
    "", "Was in die Feststellungserklärung gehört",
    ...tabelle(["Formular", "Zeile", "Kz", "Person", "Bezeichnung", "Eintrag"], f.eintragungen.map((e) => [e.formular, e.zeile === null ? "offen" : String(e.zeile), e.kennzahl ?? "", e.person ?? "alle", e.text, e.eingabe]), [1, 2, 5]),
    ...(offen ? ["„offen“ heißt: Die Zeile haben wir nicht am Vordruck geprüft. Such das Feld nach der Bezeichnung."] : []),
    ...(vermietung ? [] : ["Dazu kommen die Namen, Adressen und Steuernummern der Beteiligten und die Anlage EÜR der GbR. Ihre Zeilen zeigt der Befehl „euer“."]),
    ...liste("Rechenweg:", f.rechenweg),
    ...liste("Hinweise:", f.hinweise),
    ...liste("Quellen:", f.quellen.map((x) => `${x.titel}: ${x.url}`)),
    ...nichtUnterstuetzt(f.nichtUnterstuetzt),
    ...SCHLUSS, "",
  ].join("\n");
}
