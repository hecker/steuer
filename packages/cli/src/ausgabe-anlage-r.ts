import { type AnlageR, alsText } from "@steuern/rechenkern";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

export function anlageRText(a: AnlageR): string {
  const v = a.vorsorge;
  const vorsorge = ([["Krankenversicherung", v.krankenCent], ["Pflegeversicherung", v.pflegeCent], ["Davon erstattet", v.erstattetCent], ["Zuschuss des Rententrägers", v.zuschussCent]] as const).filter(([, c]) => c !== 0);
  return [
    `Anlage R ${a.jahr}: ${a.name}`,
    "",
    "Das ist der Teil der Rente, der zum Einkommen zählt. Wie viel Steuer daraus wird, zeigt „pnpm steuern est“.",
    "",
    ...tabelle(["Rente", "im Jahr", "Prozentsatz", "steuerfrei", "steuerpflichtig"], a.renten.map((r) => [r.name, alsText(r.rentenbetragCent), `${String(r.anteil).replace(".", ",")} %`, alsText(r.steuerfreiCent), alsText(r.steuerpflichtigCent)]), [1, 2, 3, 4]),
    "",
    ...tabelle(["Einkünfte aus Renten", ""], [
      ["Steuerpflichtiger Teil", alsText(a.steuerpflichtigCent)],
      [a.abzug === "werbungskosten" ? "Werbungskosten" : a.abzugCent > a.pauschbetragCent ? "Pauschbetrag für Werbungskosten, dazu Gewerkschaft" : "Pauschbetrag für Werbungskosten", alsText(-a.abzugCent)],
      ["Einkünfte", alsText(a.einkuenfteCent)],
    ], [1]),
    ...liste("Rechenweg:", a.rechenweg),
    ...(vorsorge.length > 0 ? ["", ...tabelle(["Für die Anlage Vorsorgeaufwand, rechnet „est“ mit", ""], vorsorge.map(([was, c]) => [was, alsText(c)]), [1])] : []),
    "", "Ausfüllhilfe für die Anlage R, höchstens zwei Renten je Blatt. „offen“ heißt: Die Zeile ist nicht am Vordruck geprüft.",
    ...tabelle(["Blatt", "Zeile", "Kz", "Was", "Eintragen"], a.ausfuellhilfe.map((e) => [String(e.blatt), e.zeile === null ? "offen" : String(e.zeile), e.kennzahl ?? "", e.was, e.eingabe]), [0, 1, 2, 4]),
    ...liste("Hinweise:", a.hinweise),
    ...nichtUnterstuetzt(a.nichtUnterstuetzt),
    ...SCHLUSS,
    "",
  ].join("\n");
}
