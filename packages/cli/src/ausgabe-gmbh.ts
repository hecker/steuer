import { type Gmbhabschluss, alsText, tagAlsText } from "@steuern/rechenkern";
import { ANHANG, eroeffnungText, kapitalText, offenlegungText, posten, rechnung, steueraufwandText, steuernText, zeitraum } from "./ausgabe-holding.ts";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

export function gmbhText(a: Gmbhabschluss): string {
  const { bilanz: b } = a;
  const ergebnis = a.jahresergebnisCent >= 0 ? "Jahresüberschuss" : "Jahresfehlbetrag";
  return [
    `Jahresabschluss und Steuern ${a.jahr}: ${a.firma}`,
    "",
    `${ergebnis}: ${alsText(Math.abs(a.jahresergebnisCent))}`,
    ...eroeffnungText(a),
    ...rechnung(`Bilanz am 31.12.${a.jahr}: Vermögen`, posten(b.aktiva), [["Summe", b.summeCent]]),
    ...rechnung("Kapital und Schulden", posten(b.passiva), [["Summe", b.summeCent]]),
    ...liste("Davon:", [
      ...kapitalText(b),
      ...(b.davonVortragCent === null ? [] : [`Im Bilanzgewinn enthaltener Vortrag: ${alsText(b.davonVortragCent)}`]),
      ...(b.davonVerbindlichkeitenGegenueberGesellschafterCent === 0 ? [] : [`Verbindlichkeiten gegenüber Gesellschaftern: ${alsText(b.davonVerbindlichkeitenGegenueberGesellschafterCent)}`]),
    ]),
    ...rechnung(`Gewinn- und Verlustrechnung ${zeitraum(a)}`, posten(a.guv), [
      [`17. ${ergebnis}`, a.jahresergebnisCent],
      ...(a.einstellungRuecklageCent === 0 ? [] : [["Davon in die gesetzliche Rücklage", a.einstellungRuecklageCent] as const]),
    ]),
    ...steueraufwandText(a),
    ...steuernText(a),
    ...offenlegungText(a.offenlegung),
    ...liste(ANHANG[a.offenlegung.anhang], a.anhang),
    ...liste("Fristen:", a.fristen.map((f) => `${tagAlsText(f.bis)}: ${f.was}`)),
    "", "Ausfüllhilfe. „offen“ heißt: Die Zeile ist nicht am amtlichen Vordruck geprüft.",
    ...tabelle(["Vordruck", "Zeile", "Was", "Betrag"], a.ausfuellhilfe.map((e) => [e.vordruck, e.zeile ?? "offen", e.was, alsText(e.betragCent)]), [3]),
    ...liste("Hinweise:", a.hinweise),
    ...nichtUnterstuetzt(a.nichtUnterstuetzt),
    ...SCHLUSS,
    "",
  ].join("\n");
}
