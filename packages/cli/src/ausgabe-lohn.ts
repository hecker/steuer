import { LOHN_PHASEN, type Lohnsteueranmeldung, type Lohnvorbereitung, alsText, tagAlsText } from "@steuern/rechenkern";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

const ARTEN = { minijob: "Minijob", angestellt: "Anstellung", geschaeftsfuehrung: "Geschäftsführergehalt" } as const;

export function lohnText(l: Lohnvorbereitung): string {
  const k = l.kosten;
  return [
    `${ARTEN[l.beschaeftigung]} vorbereiten: ${l.arbeitgeber}`, `Beginn: ${tagAlsText(l.beginn)}`,
    ...(l.fehlt.length > 0 ? liste("ACHTUNG, zahl noch kein Gehalt. Das fehlt vorher:", l.fehlt) : []),
    ...liste("Ergebnis:", l.ergebnis),
    ...(k ? ["", ...tabelle(["Kosten im Monat", "Satz", "Betrag"], [
      ["Lohn", "", alsText(k.lohnCent)], ...k.posten.map((p) => [p.text, p.satz, alsText(p.cent)]), ["Zusammen, ohne Umlagen und Berufsgenossenschaft", "", alsText(k.summeCent)],
    ], [1, 2])] : []),
    ...LOHN_PHASEN.flatMap((phase) => {
      const schritte = l.schritte.filter((s) => s.phase === phase);
      return schritte.length === 0 ? [] : liste(`${phase}:`, schritte.map((s) => `${s.bis ? `bis ${tagAlsText(s.bis)}: ` : ""}${s.text} (${s.fundstelle})`));
    }),
    ...liste("Hinweise:", l.hinweise),
    ...(l.offeneRechtsfragen.length > 0 ? liste("Offene Rechtsfragen:", l.offeneRechtsfragen) : []),
    ...liste("Quellen:", l.quellen.map((q) => `${q.titel}: ${q.url}`)),
    ...nichtUnterstuetzt(l.nichtUnterstuetzt),
    ...SCHLUSS, "",
  ].join("\n");
}

export function lohnsteuerText(l: Lohnsteueranmeldung): string {
  const f = l.frist;
  const verschoben = f.verschobenWegen ? ` (der ${tagAlsText(f.gesetzlich)} ist kein Werktag: ${f.verschobenWegen})` : "";
  return [
    `Lohnsteuer-Anmeldung ${l.zeitraum.bezeichnung}${l.berichtigt ? ", berichtigt" : ""}: ${l.arbeitgeber}`, "",
    l.unterschiedCent === null
      ? `Zu zahlen: ${alsText(l.zuZahlenCent)}`
      : `Gesamtbetrag neu: ${alsText(l.gesamtCent)}, Unterschied zur letzten Anmeldung: ${alsText(l.unterschiedCent)}. Noch zu zahlen: ${alsText(l.zuZahlenCent)}`,
    `Anmelden und zahlen bis: ${tagAlsText(f.faellig)}${verschoben}`, "",
    ...tabelle(["Zeile", "Kennzahl", "Angabe", "Wert"], l.eintragungen.map((e) => [String(e.zeile), e.kennzahl, e.text, e.wert]), [3]),
    "", `Wie oft anmelden: ${l.rhythmusGrund}`,
    ...(l.fristen.length > 1 ? liste(`Alle Fristen für ${l.jahr}:`, l.fristen.map((x) => `${x.zeitraum.bezeichnung}: ${tagAlsText(x.faellig)}`)) : []),
    ...liste("Hinweise:", l.hinweise),
    ...liste("Quellen:", l.quellen.map((q) => `${q.titel}: ${q.url}`)),
    ...nichtUnterstuetzt(l.nichtUnterstuetzt),
    ...SCHLUSS, "",
  ].join("\n");
}
