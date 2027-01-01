import { type Auskunftsergebnis, SteuernFehler, alsText, tagAlsText } from "@steuern/rechenkern";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

function gebuehr(a: Auskunftsergebnis): string[] {
  const g = a.gebuehr;
  if (g.art === "zeit") {
    return [
      `Gebühr nach Zeit: ${alsText(g.jeHalbeStundeCent)} je angefangene halbe Stunde, unter ${g.freiUnterMinuten / 60} Stunden keine`,
      ...g.beispiele.map((b) => `- ${b.stunden} Stunden Bearbeitung: ${alsText(b.gebuehrCent)}`),
    ];
  }
  return [`Voraussichtliche Gebühr: ${g.schritte.length === 0 ? "keine" : alsText(g.gebuehrCent)}`];
}

export function auskunftText(a: Auskunftsergebnis): string {
  const w = a.gegenstandswert;
  return [
    `Verbindliche Auskunft: ${a.vorhaben}`, `Antrag von ${a.antragsteller.join(", ")}`, "",
    a.zuSpaet ? "ACHTUNG: Der geplante Tag ist erreicht oder vorbei. Ist der Schritt passiert, gibt es keine verbindliche Auskunft mehr." : "Nach deinen Angaben spricht nichts gegen einen Antrag. Ob es eine Auskunft gibt, entscheidet das Finanzamt.", "",
    ...gebuehr(a),
    `Entscheiden soll das Finanzamt bis ${tagAlsText(a.entscheidungBis)}, wenn der Antrag am ${tagAlsText(a.eingang)} ankommt. Sicher ist das nicht.`,
    ...(a.fehlt.length > 0 ? liste("Das fehlt noch im Antrag:", a.fehlt) : ["Vorlage für den Antrag: derselbe Befehl mit --schreiben"]),
    ...(w ? ["", ...tabelle(["Gegenstandswert", "deine Ansicht", "Gegenteil", "Unterschied"], [
      ...w.zeilen.map((z) => [z.text, alsText(z.eigeneAnsichtCent), alsText(z.gegenansichtCent), alsText(z.unterschiedCent)]),
      ...(w.zeilen.length > 1 ? [["Zusammen", "", "", alsText(w.summeCent)]] : []),
      ...(w.jahre > 1 ? [[`Im Durchschnitt je Jahr (${w.jahre} Jahre)`, "", "", alsText(w.wertCent)]] : []),
    ], [1, 2, 3])] : []),
    ...(a.gebuehr.art === "wert" && a.gebuehr.schritte.length > 0 ? ["", ...tabelle(["Gebühr nach § 34 GKG", ""], [
      ...a.gebuehr.schritte.map((s) => [s.text, alsText(s.betragCent)]), ["Gebühr", alsText(a.gebuehr.gebuehrCent)],
    ], [1])] : []),
    ...liste("Hinweise:", a.hinweise),
    ...liste("Offene Rechtsfragen:", a.offeneRechtsfragen),
    ...liste("Quellen:", a.quellen.map((q) => `${q.titel}: ${q.url}`)),
    ...nichtUnterstuetzt(a.nichtUnterstuetzt),
    ...SCHLUSS, "",
  ].join("\n");
}

export function antragText(a: Auskunftsergebnis): string {
  if (!a.brief) throw new SteuernFehler(["Die Vorlage gibt es erst, wenn alles ausgefüllt ist. Ein unvollständiger Antrag kann abgelehnt werden und trotzdem Gebühr kosten.", ...a.fehlt]);
  const strich = "-".repeat(60);
  return [
    "Vorlage, nur verwenden, wenn jeder Satz stimmt. Die eckigen Klammern füllst du selbst aus.",
    "Die Texte zu deinem Fall stehen so da, wie sie in der Datei sind. Das Programm hat sie nicht geprüft.",
    "Abgeben kannst du den Antrag schriftlich oder elektronisch (§ 1 Abs. 1 StAuskV). Welchen elektronischen Weg dein Finanzamt annimmt, fragst du vorher dort. Häng Verträge und andere Unterlagen an.",
    "", strich, a.brief, strich, ...SCHLUSS, "",
  ].join("\n");
}
