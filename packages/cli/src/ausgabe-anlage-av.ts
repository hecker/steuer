import { type AnlageAv, alsText, mitBesoldung, tagAlsText } from "@steuern/rechenkern";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

type Zeile = [string, string];
const wennMehr = (text: string, cent: number): Zeile[] => (cent > 0 ? [[text, alsText(cent)]] : []);

export function anlageAvText(a: AnlageAv): string {
  const v = a.vergleich;
  const ergebnis = v === null
    ? `Zulagen: ${alsText(a.zulageCent + a.bonusCent)}. Ob der Abzug bei der Steuer mehr bringt, zeigt ${a.jahr <= 2026 && !mitBesoldung(a) ? "„pnpm steuern est“ mit dieser Datei hinter --anlage" : "das Programm, wenn du „zuVersteuerndesEinkommen“ einträgst"}.`
    : v.guenstiger === "abzug"
      ? `Der Abzug bei der Steuer ist besser. Zusätzlich zur Zulage spart er ${alsText(v.zusaetzlichCent)}.`
      : "Die Zulage ist mindestens so gut wie der Abzug. Es bleibt bei der Zulage.";
  return [
    `Anlage AV ${a.jahr}: ${a.name}`,
    "",
    ergebnis,
    `Zulageantrag beim Anbieter bis ${tagAlsText(a.antragBis)}.`,
    ...a.personen.flatMap((p) => p.recht === null ? ["", `${p.name}: keine Zulage, kein Vertrag.`] : ["", ...tabelle([`${p.name}, ${p.recht === "alt" ? "altes Recht (Riester)" : "neues Recht ab 2027"}`, ""], [
      ["Eigene Beiträge", alsText(p.beitragCent)],
      ...(p.mindesteigenbeitragCent === null ? [] : [[p.recht === "alt" ? "Nötig für die volle Zulage" : "Mindestens nötig für eine Zulage", alsText(p.mindesteigenbeitragCent)] as Zeile]),
      ...wennMehr("Davon fehlt", p.fehltCent),
      ["Grundzulage", alsText(p.grundzulageCent)],
      ...wennMehr("Einmaliger Bonus für junge Sparer", p.bonusCent),
      ...p.kinderzulagen.map((k): Zeile => [`Kinderzulage ${k.kind}`, alsText(k.betragCent)]),
      ["Zulagen zusammen", alsText(p.zulageCent + p.bonusCent)],
    ], [1])]),
    "",
    ...tabelle(["Abzug bei der Steuer", ""], [
      ["Höchstens abziehbar, Beiträge und Zulagen", alsText(a.abzugCent)],
      ...(v === null ? [] : [["Der Abzug spart", alsText(v.ersparnisCent)], ["Zulagen ohne Bonus", alsText(a.zulageCent)], ["Zusätzlich durch den Abzug", alsText(v.zusaetzlichCent)]]),
      ...(v?.aufteilung && v.aufteilung.length > 1 ? v.aufteilung.map((x) => [`Davon für ${x.name}`, alsText(x.betragCent)]) : []),
    ], [1]),
    ...(a.ausfuellhilfe.length === 0 ? [] : ["", "Ausfüllhilfe. „offen“ heißt: Die Zeile ist nicht am Vordruck geprüft.",
      ...tabelle(["Formular", "Zeile", "Kz", "Was", "Eintragen"], a.ausfuellhilfe.map((e) => [e.formular, e.zeile === null ? "offen" : String(e.zeile), e.kennzahl ?? "offen", e.text, e.eingabe]), [1, 2, 4])]),
    ...liste("Rechenweg:", a.rechenweg),
    ...liste("Offen:", a.offen),
    ...liste("Hinweise:", a.hinweise),
    ...nichtUnterstuetzt(a.nichtUnterstuetzt),
    ...SCHLUSS,
    "",
  ].join("\n");
}
