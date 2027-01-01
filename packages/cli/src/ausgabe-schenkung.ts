import { type SchenkungEintrag, type Schenkungsergebnis, SteuernFehler, alsText, tagAlsText } from "@steuern/rechenkern";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

export function schenkungText(s: Schenkungsergebnis): string {
  const schenkung = s.art === "schenkung";
  return [
    `${schenkung ? "Schenkung" : "Erbschaft"} von ${s.von} an ${s.an}, ${tagAlsText(s.am)}`,
    "",
    `Voraussichtliche Steuer: ${alsText(s.steuerCent)}`,
    `Steuerklasse ${"I".repeat(s.steuerklasse)}, persönlicher Freibetrag ${alsText(s.freibetragCent)} (${s.verhaeltnis})`,
    "", s.anzeige.noetig && s.anzeige.frist ? `Anzeige beim Finanzamt${s.anzeige.beschenkter ? " durch den Schenker" : ""}: bis ${tagAlsText(s.anzeige.frist)} (${s.anzeige.fristText})` : "Anzeige beim Finanzamt: nach deinen Angaben nicht nötig",
    ...(s.anzeige.beschenkter ? [`Anzeige durch den Beschenkten: bis ${tagAlsText(s.anzeige.beschenkter.frist)} (${s.anzeige.beschenkter.fristText})`] : []),
    s.anzeige.grund,
    ...(s.brief ? ["Vorlage für den Brief: derselbe Befehl mit --schreiben"] : []),
    ...s.rechnung.flatMap((r) => ["", ...tabelle([r.titel, ""], r.schritte.map((z) => [z.text, alsText(z.betragCent)]), [1])]),
    ...ausfuellhilfeText(s),
    ...liste("Diese Tage merken:", s.termine.map((t) => `${tagAlsText(t.am)}: ${t.was}`)),
    ...(schenkung ? [
      "", `Freibetrag für weitere Schenkungen von ${s.von}: noch ${alsText(s.freibetragRestCent)}`,
      ...s.zaehltNichtMehr.map((z) => `- ${alsText(z.wertCent)} vom ${tagAlsText(z.am)} zählen ab ${tagAlsText(z.ab)} nicht mehr mit`),
    ] : []),
    ...liste("Hinweise:", s.hinweise),
    ...liste("Quellen:", s.quellen.map((q) => `${q.titel}: ${q.url}`)),
    ...nichtUnterstuetzt(s.nichtUnterstuetzt),
    ...SCHLUSS, "",
  ].join("\n");
}

function ausfuellhilfeText({ ausfuellhilfe: a }: Schenkungsergebnis): string[] {
  if (!a) return [];
  const inhalt = (e: SchenkungEintrag): string => [...(e.wertCent === null ? [] : [alsText(e.wertCent)]), ...(e.angabe ? [e.angabe] : []), ...(e.eintrag ? [e.eintrag] : [])].join(". ");
  return [
    "", "Zeilen in der amtlichen Steuererklärung, falls das Finanzamt sie verlangt:", "",
    ...tabelle(["Vordruck", "Zeile", "Was", "Eintragen"], a.eintraege.map((e) => [e.vordruck, e.zeile === null ? "offen" : String(e.zeile), e.was, inhalt(e)]), [1]),
    ...liste("Diese Anlagen gehören dazu:", a.anlagen),
    ...liste("Zum Ausfüllen:", a.hinweise),
  ];
}

export function anzeigeText(s: Schenkungsergebnis): string {
  if (!s.brief || !s.anzeige.frist) throw new SteuernFehler(`Für diesen Fall gibt es keine Vorlage. ${s.anzeige.grund}`);
  const strich = "-".repeat(60);
  return [
    "Vorlage, nur verwenden, wenn jeder Satz stimmt. Die eckigen Klammern füllst du selbst aus.",
    `Ankommen muss der Brief spätestens am ${tagAlsText(s.anzeige.frist)}.${s.anzeige.beschenkter ? " Das ist die Frist des Schenkers. Der Beschenkte hätte allein länger Zeit." : ""}`,
    "Zuständig ist ein Finanzamt für Erbschaft- und Schenkungsteuer, oft nicht dein eigenes. Frag dort nach oder such es auf der Seite deiner Landesfinanzverwaltung.",
    "", strich, s.brief, strich, ...SCHLUSS, "",
  ].join("\n");
}
