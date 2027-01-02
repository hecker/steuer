import type { Einnahme, Kategorie } from "../buchungen/format.ts";
import type { Nebenleistungskonto } from "../gemeinsam/nebenleistungen.ts";
import type { Konto, Kontoart } from "../holding/konten.ts";

/** Nummern nach § 266 Abs. 2 HGB */
export const GMBH_AKTIVA = {
  "A.I": "Immaterielle Vermögensgegenstände",
  "A.II.3": "Andere Anlagen, Betriebs- und Geschäftsausstattung",
  "A.II.4": "Geleistete Anzahlungen auf Anlagen",
  "B.I.3": "Waren und Material",
  "B.I.4": "Geleistete Anzahlungen auf Waren",
  "B.II.1": "Forderungen aus Lieferungen und Leistungen",
  "B.II.4": "Sonstige Vermögensgegenstände",
  // Gesondert auszuweisen (§ 272 Abs. 1 Satz 3 HGB), § 266 HGB hat dafür keine Nummer.
  "B.II.5": "Eingeforderte, noch nicht eingezahlte Einlagen",
  "B.IV": "Kasse und Bankguthaben",
  C: "Rechnungsabgrenzungsposten",
} as const;

/** Nummern nach § 266 Abs. 3 HGB */
export const GMBH_PASSIVA = {
  "A.I": "Gezeichnetes Kapital",
  "A.II": "Kapitalrücklage",
  "A.III": "Gesetzliche Rücklage",
  "A.IV": "Gewinnvortrag",
  "A.V": "Jahresüberschuss",
  "B.2": "Steuerrückstellungen",
  "B.3": "Sonstige Rückstellungen",
  "C.2": "Verbindlichkeiten gegenüber Kreditinstituten",
  "C.3": "Erhaltene Anzahlungen",
  "C.4": "Verbindlichkeiten aus Lieferungen und Leistungen",
  "C.8": "Sonstige Verbindlichkeiten",
  D: "Rechnungsabgrenzungsposten",
} as const;

/** Nummern nach § 275 Abs. 2 HGB */
export const GMBH_GUV = {
  "1": "Umsatzerlöse",
  "4": "Sonstige betriebliche Erträge",
  "5a": "Aufwendungen für Waren und Material",
  "5b": "Aufwendungen für bezogene Leistungen",
  "6a": "Löhne und Gehälter",
  "6b": "Soziale Abgaben",
  "7a": "Abschreibungen",
  "8": "Sonstige betriebliche Aufwendungen",
  "13": "Zinsen und ähnliche Aufwendungen",
  "14": "Steuern vom Einkommen und vom Ertrag",
} as const;

/** Aufwandskonto je Kategorie der Buchungsdatei */
export const AUFWANDSKONTO: Readonly<Record<Kategorie, string>> = {
  waren: "5000", fremdleistungen: "5090", personal: "6000", miete: "6310", grundstueck: "6315", telekommunikation: "6320", reise: "6330", fortbildung: "6335",
  beratung: "6340", mieteBeweglich: "6345", reparatur: "6350", beitraege: "6355", edv: "6360", arbeitsmittel: "6365", entsorgung: "6370",
  verpackungTransport: "6375", werbung: "6380", schuldzinsenAnlage: "7000", schuldzinsenUebrige: "7000", geschenke: "6385", bewirtung: "6390",
  // Bei UG und GmbH abgelehnt, steht hier nur, damit keine Kategorie fehlt
  arbeitszimmer: "6310",
  // Fahrtkosten mit „fahrzeug“, z. B. Tanken, gehören auch zu den Autokosten, siehe `kostenart`.
  kfzLeasing: "6396", kfzSteuernVersicherung: "6397", fahrtkosten: "6395", nichtAbziehbar: "6490", uebrige: "6400",
};

export const GMBH_NEBENLEISTUNGEN: Readonly<Record<Nebenleistungskonto, string>> = {
  "233a abziehbar": "7110", "233a nicht abziehbar": "7115", "234bis237 abziehbar": "7120", "234bis237 nicht abziehbar": "7125", "andere abziehbar": "7130", "andere nicht abziehbar": "7135",
};
export const ZINSEN_FUER_DARLEHEN = ["7000", "7010", "7020"] as const;

const FEST: readonly (readonly [string, string, Kontoart, string])[] = [
  ["1010", "Software und andere immaterielle Anlagen", "aktiv", "A.I"],
  ["1015", "Anzahlungen auf Software und andere immaterielle Anlagen", "aktiv", "A.I"],
  ["1020", "Geräte, Möbel und andere Anlagen", "aktiv", "A.II.3"],
  ["1025", "Autos", "aktiv", "A.II.3"],
  ["1030", "Anzahlungen auf Geräte, Möbel und andere Anlagen", "aktiv", "A.II.4"],
  ["1100", "Waren und Material", "aktiv", "B.I.3"],
  ["1110", "Anzahlungen auf Waren", "aktiv", "B.I.4"],
  ["1200", "Offene Rechnungen an Kunden", "aktiv", "B.II.1"],
  ["1300", "Hinterlegte Kautionen", "aktiv", "B.II.4"],
  ["1310", "Andere geleistete Anzahlungen", "aktiv", "B.II.4"],
  ["1320", "Guthaben bei Lieferanten", "aktiv", "B.II.4"],
  ["1330", "Offene Forderungen aus dem Verkauf von Anlagen", "aktiv", "B.II.4"],
  ["1350", "Eingeforderte, noch nicht eingezahlte Einlagen", "aktiv", "B.II.5"],
  ["1400", "Forderung Körperschaftsteuer", "aktiv", "B.II.4"],
  ["1410", "Forderung Solidaritätszuschlag", "aktiv", "B.II.4"],
  ["1420", "Forderung Gewerbesteuer", "aktiv", "B.II.4"],
  ["1430", "Forderung Umsatzsteuer", "aktiv", "B.II.4"],
  ["1500", "Kasse und Bank", "aktiv", "B.IV"],
  ["1600", "Im Voraus bezahlte Kosten", "aktiv", "C"],
  ["2000", "Stammkapital", "passiv", "A.I"],
  ["2005", "Nicht eingeforderte ausstehende Einlagen", "passiv", "A.I"],
  ["2010", "Kapitalrücklage", "passiv", "A.II"],
  ["2015", "Gesetzliche Rücklage der UG", "passiv", "A.III"],
  ["2020", "Gewinnvortrag oder Verlustvortrag", "passiv", "A.IV"],
  ["2030", "Jahresergebnis", "passiv", "A.V"],
  ["2040", "Einstellung in die gesetzliche Rücklage", "passiv", "A.V"],
  ["2100", "Rückstellung Gewerbesteuer", "passiv", "B.2"],
  ["2110", "Sonstige Rückstellungen", "passiv", "B.3"],
  ["2120", "Rückstellung Körperschaftsteuer", "passiv", "B.2"],
  ["2130", "Rückstellung Solidaritätszuschlag", "passiv", "B.2"],
  ["2200", "Offene Rechnungen von Lieferanten", "passiv", "C.4"],
  ["2210", "Anzahlungen von Kunden", "passiv", "C.3"],
  ["2300", "Darlehen von Gesellschaftern", "passiv", "C.8"],
  ["2320", "Wandeldarlehen", "passiv", "C.8"],
  ["2330", "Geld für eine Kapitalerhöhung, die noch nicht eingetragen ist", "passiv", "C.8"],
  ["2350", "Bankdarlehen", "passiv", "C.2"],
  ["2400", "Einbehaltene Steuer auf Ausschüttungen", "passiv", "C.8"],
  ["2410", "Geschuldete Umsatzsteuer", "passiv", "C.8"],
  ["2420", "Guthaben von Kunden", "passiv", "C.8"],
  ["2430", "Offene Löhne, Lohnsteuer und Sozialabgaben", "passiv", "C.8"],
  ["2600", "Im Voraus erhaltene Erlöse", "passiv", "D"],
  ["4000", "Umsatzerlöse mit 19 % Umsatzsteuer", "ertrag", "1"],
  ["4010", "Umsatzerlöse mit 7 % Umsatzsteuer", "ertrag", "1"],
  ["4020", "Umsatzerlöse, Lieferungen in die EU", "ertrag", "1"],
  ["4030", "Umsatzerlöse, in Deutschland nicht steuerbar", "ertrag", "1"],
  ["4040", "Umsatzerlöse, der Kunde schuldet die Umsatzsteuer", "ertrag", "1"],
  ["4050", "Umsatzerlöse als Kleinunternehmer", "ertrag", "1"],
  ["4060", "Umsatzerlöse, steuerfrei nach § 4 Nr. 8 bis 29 UStG", "ertrag", "1"],
  ["4065", "Umsatzerlöse aus Vermietung, steuerfrei", "ertrag", "1"],
  ["4070", "Umsatzerlöse, Ausfuhr in Länder außerhalb der EU", "ertrag", "1"],
  ["4080", "Umsatzerlöse, steuerfrei nach § 4 Nr. 2 bis 7 UStG", "ertrag", "1"],
  ["4090", "Umsatzerlöse ohne Angabe zur Umsatzsteuer", "ertrag", "1"],
  ["4100", "Andere Erträge", "ertrag", "4"],
  ["4105", "Gegenwert für privat genutzte Firmenwagen, ohne Umsatzsteuer", "ertrag", "4"],
  ["4110", "Gewinn aus dem Verkauf von Anlagen", "ertrag", "4"],
  ["4120", "Auflösung von Rückstellungen", "ertrag", "4"],
  ["4130", "Ertrag aus dem Verzicht auf Darlehen", "ertrag", "4"],
  ["5000", "Waren und Material", "aufwand", "5a"],
  ["5010", "Fremdleistungen mit Vorsteuer", "aufwand", "5b"],
  ["5020", "Fremdleistungen ohne Vorsteuer", "aufwand", "5b"],
  ["5030", "Fremdleistungen nach § 13b UStG mit Vorsteuer", "aufwand", "5b"],
  ["5040", "Fremdleistungen nach § 13b UStG ohne Vorsteuer", "aufwand", "5b"],
  ["5090", "Fremdleistungen ohne Angabe zur Umsatzsteuer", "aufwand", "5b"],
  ["6000", "Löhne und Gehälter", "aufwand", "6a"],
  ["6005", "Lohn durch privat genutzte Firmenwagen", "aufwand", "6a"],
  ["6010", "Sozialabgaben des Arbeitgebers", "aufwand", "6b"],
  ["6100", "Abschreibungen auf Geräte, Möbel und andere Anlagen", "aufwand", "7a"],
  ["6105", "Abschreibungen auf Software und andere immaterielle Anlagen", "aufwand", "7a"],
  ["6110", "Geringwertige Wirtschaftsgüter", "aufwand", "7a"],
  ["6310", "Miete", "aufwand", "8"],
  ["6315", "Grundstückskosten", "aufwand", "8"],
  ["6320", "Telefon und Internet", "aufwand", "8"],
  ["6330", "Reisekosten", "aufwand", "8"],
  ["6335", "Fortbildung", "aufwand", "8"],
  ["6340", "Beratung und Buchführung", "aufwand", "8"],
  ["6345", "Miete und Leasing von Geräten", "aufwand", "8"],
  ["6350", "Reparaturen", "aufwand", "8"],
  ["6355", "Beiträge und Versicherungen", "aufwand", "8"],
  ["6360", "Software und IT", "aufwand", "8"],
  ["6365", "Arbeitsmittel", "aufwand", "8"],
  ["6370", "Entsorgung", "aufwand", "8"],
  ["6375", "Verpackung und Transport", "aufwand", "8"],
  ["6380", "Werbung", "aufwand", "8"],
  ["6385", "Geschenke", "aufwand", "8"],
  ["6390", "Bewirtung, abziehbar", "aufwand", "8"],
  ["6391", "Bewirtung, nicht abziehbar", "aufwand", "8"],
  ["6395", "Fahrtkosten", "aufwand", "8"],
  ["6396", "Leasing von Autos", "aufwand", "8"],
  ["6397", "Autos: Tanken, Strom, Werkstatt, Steuer und Versicherung", "aufwand", "8"],
  ["6400", "Übrige Kosten", "aufwand", "8"],
  ["6410", "Kosten aus Rückstellungen", "aufwand", "8"],
  ["6420", "Verlust aus dem Abgang von Anlagen", "aufwand", "8"],
  ["6490", "Steuerlich nicht abziehbare Kosten", "aufwand", "8"],
  ["7000", "Zinsen für Darlehen", "aufwand", "13"],
  ["7010", "Zinsen an Gesellschafter mit mehr als 25 % Beteiligung", "aufwand", "13"],
  ["7020", "Zinsen an andere Gesellschafter", "aufwand", "13"],
  ["7110", "Zinsen nach § 233a AO, abziehbar", "aufwand", "13"],
  ["7115", "Zinsen nach § 233a AO, nicht abziehbar", "aufwand", "13"],
  ["7120", "Zinsen nach §§ 234 bis 237 AO, abziehbar", "aufwand", "13"],
  ["7125", "Zinsen nach §§ 234 bis 237 AO, nicht abziehbar", "aufwand", "13"],
  ["7130", "Andere Nebenleistungen zu Steuern, abziehbar", "aufwand", "13"],
  ["7135", "Andere Nebenleistungen zu Steuern, nicht abziehbar", "aufwand", "13"],
  ["7600", "Körperschaftsteuer", "aufwand", "14"],
  ["7610", "Solidaritätszuschlag", "aufwand", "14"],
  ["7620", "Gewerbesteuer", "aufwand", "14"],
  ["7630", "Steuern für Vorjahre", "aufwand", "14"],
];

/** Der Umsatz ist für die E-Bilanz nach seiner Umsatzsteuer getrennt. */
export function erloeskonto(b: Einnahme): string {
  switch (b.steuerfall) {
    case "regel-19": return "4000";
    case "regel-7": return "4010";
    case "eu-lieferung": return "4020";
    case "eu-leistung":
    case "ausland": return "4030";
    case "13b-kunde-schuldet": return "4040";
    case "kleinunternehmer": return "4050";
    case "steuerfrei-ohne-vorsteuer": return b.vorschrift === "§ 4 Nr. 12" ? "4065" : "4060";
    case "steuerfrei-mit-vorsteuer":
      // Die Lohnveredelung für die Ausfuhr steht auch in § 4 Nr. 1 Buchst. a UStG.
      if (b.vorschrift === "ausfuhr" || b.vorschrift === "lohnveredelung") return "4070";
      if (/^§ 4 Nr\. [2-7]/.test(b.vorschrift ?? "")) return "4080";
      return b.vorschrift?.startsWith("§ 4 Nr.") ? "4060" : "4090";
    case "kein-umsatz": return "4100";
  }
}

export const GMBH_KONTEN: ReadonlyMap<string, Konto> = new Map(FEST.map(([nummer, name, art, posten]) => [nummer, { nummer, name, art, posten }]));
/** Konten, für die es einen Schlusssaldo des Vorjahres geben kann. 2040 wird am Jahresende in 2015 und 2030 verrechnet, 2330 und 2400 sind dann immer leer. */
export const SALDENKONTEN: ReadonlySet<string> = new Set([...GMBH_KONTEN.values()].filter((k) => (k.art === "aktiv" || k.art === "passiv") && !["2040", "2330", "2400"].includes(k.nummer)).map((k) => k.nummer));
