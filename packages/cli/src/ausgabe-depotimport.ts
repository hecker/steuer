import { type Depotimport, type Zeilenergebnis, alsEingabe, alsText, tagAlsText } from "@steuern/rechenkern";
import { SCHLUSS, kurz, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

const ZIEL = { "anlage-kap": "Anlage KAP", krypto: "Krypto", holding: "Holding", bescheinigung: "Vergleich mit der Jahressteuerbescheinigung" } as const;
const ARTEN: Readonly<Record<string, string>> = { kauf: "Kauf", verkauf: "Verkauf", dividende: "Dividende", zinsen: "Zinsen", gebuehr: "Gebühr", steuer: "Steuer", steuererstattung: "Erstattung" };

/** Gleiche Gründe zusammen, damit man bei vielen Zeilen noch etwas sieht */
function gruende(titel: string, zeilen: readonly Zeilenergebnis[]): string[] {
  const gruppen = new Map<string, number[]>();
  for (const z of zeilen) gruppen.set(`${z.datei}\n${z.text}`, [...(gruppen.get(`${z.datei}\n${z.text}`) ?? []), z.zeile]);
  return liste(titel, [...gruppen].map(([schluessel, nummern]) => {
    const [datei = "", text = ""] = schluessel.split("\n");
    return `${datei}, ${nummern.length === 1 ? "Zeile" : "Zeilen"} ${nummern.join(", ")}: ${text}`;
  }));
}

export function depotimportText(d: Depotimport): string {
  const mitDatei = new Set(d.zeilen.map((z) => z.datei)).size > 1;
  const { zeilen, uebernommen, nichtNoetig, vonHand } = d.zaehlung;
  return [
    `${ZIEL[d.ziel]}${d.jahr === null ? "" : ` ${d.jahr}`}, aus CSV: ${d.depot}`, "",
    `${zeilen} ${zeilen === 1 ? "Zeile" : "Zeilen"} mit Daten: ${uebernommen} übernommen, ${nichtNoetig} nicht nötig, ${vonHand} von Hand einzutragen.`,
    "Das ist eine Vorschau. Das Programm ändert keine Datei. Bitte zuerst mit den Abrechnungen vergleichen.",
    ...(d.abgleich ? ["", d.abgleich.passt ? "Die Steuer in der CSV passt zur Bescheinigung." : "Die Steuer in der CSV passt nicht zur Bescheinigung.", ...tabelle(["", "CSV", "Bescheinigung", "Unterschied"], d.abgleich.zeilen.map((z) => [z.was, alsText(z.dateiCent), alsText(z.bescheinigungCent), alsText(z.unterschiedCent)]), [1, 2, 3])] : []),
    ...liste("Noch offen:", d.offen),
    ...(d.vorschau.length === 0 ? [] : ["", ...tabelle(
      [mitDatei ? "Datei, Zeile" : "Zeile", "Tag", "Art", "Wertpapier", "Stück", "Betrag", "Gebühren", "Steuer", ""],
      d.vorschau.map((v) => [mitDatei ? `${v.datei}, ${v.zeile}` : String(v.zeile), v.datumInDatei === null ? tagAlsText(v.datum) : `${tagAlsText(v.datum)} (CSV: ${tagAlsText(v.datumInDatei)})`, ARTEN[v.art] ?? v.art, kurz(v.wertpapier), v.menge, alsEingabe(v.betragCent), alsEingabe(v.gebuehrenCent), alsEingabe(v.steuerCent), v.waehrung]),
      mitDatei ? [4, 5, 6, 7] : [0, 4, 5, 6, 7],
    )]),
    ...gruende("Übernommen in einer anderen Zeile:", d.zeilen.filter((z) => z.stand === "uebernommen" && z.text !== "")),
    ...gruende("Nicht nötig:", d.zeilen.filter((z) => z.stand === "nicht-noetig")),
    ...gruende("Trägst du selbst ein:", d.zeilen.filter((z) => z.stand === "von-hand")),
    "", d.einfuegen,
    ...(d.abschnitt ? ["", JSON.stringify(d.abschnitt, null, 2)] : []),
    ...liste("Hinweise:", d.hinweise),
    ...liste("So ist die CSV aufgebaut, laut Anbieter:", d.quellen.map((q) => `${q.titel}: ${q.url}`)),
    ...nichtUnterstuetzt(d.nichtUnterstuetzt), ...SCHLUSS, "",
  ].join("\n");
}
