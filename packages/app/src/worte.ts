import type { AbgangArt, AusgabeFall, Buchung, EinnahmeFall, Stand } from "@steuern/rechenkern";

export const STAND: Readonly<Record<Stand, string>> = {
  kommt: "Kommt noch",
  laeuft: "Läuft noch",
  "zu-tun": "Zu melden",
  "frist-vorbei": "Frist vorbei, keine Zahlung gebucht",
  "ohne-zahlung": "Frist vorbei, nichts zu zahlen",
  gebucht: "Zahlung gebucht",
  "weicht-ab": "Gebuchte Zahlung weicht ab",
  "nicht-noetig": "Keine Meldung nötig",
  fehler: "Nicht berechnet",
};

export const ART: Readonly<Record<Buchung["art"], string>> = {
  einnahme: "Einnahme",
  ausgabe: "Ausgabe",
  anlage: "Anschaffung",
  umsatzsteuer: "Umsatzsteuer mit dem Finanzamt",
  privatentnahme: "Privat entnommen",
  privateinlage: "Privat eingelegt",
  homeoffice: "Tage im Homeoffice",
  kilometer: "Fahrten mit dem privaten Auto",
};

export const ABGANG: Readonly<Record<AbgangArt, string>> = {
  verkauf: "verkauft",
  entnahme: "entnommen",
  verschrottung: "verschrottet",
  verlust: "zerstört, gestohlen oder verloren",
};

export const STEUERFALL: Readonly<Record<EinnahmeFall | AusgabeFall, string>> = {
  "regel-19": "19 % Umsatzsteuer",
  "regel-7": "7 % Umsatzsteuer",
  "steuerfrei-mit-vorsteuer": "Steuerfrei, z. B. Ausfuhr",
  "steuerfrei-ohne-vorsteuer": "Steuerfrei, z. B. Heilbehandlung",
  "eu-lieferung": "Ware an ein Unternehmen im EU-Ausland",
  "eu-leistung": "Dienstleistung an ein Unternehmen im EU-Ausland",
  ausland: "In Deutschland nicht steuerbar",
  "13b-kunde-schuldet": "Der Kunde schuldet die Umsatzsteuer (§ 13b)",
  kleinunternehmer: "Kleinunternehmer, ohne Umsatzsteuer",
  "kein-umsatz": "Einnahme ohne Gegenleistung, z. B. Zuschuss",
  "inland-19": "Deutsche Rechnung mit 19 %",
  "inland-7": "Deutsche Rechnung mit 7 %",
  "ohne-umsatzsteuer": "Rechnung ohne Umsatzsteuer",
  "13b-eu-19": "Dienstleistung aus dem EU-Ausland: Du schuldest 19 % (§ 13b)",
  "13b-eu-7": "Dienstleistung aus dem EU-Ausland: Du schuldest 7 % (§ 13b)",
  "13b-drittland-19": "Dienstleistung von außerhalb der EU: Du schuldest 19 % (§ 13b)",
  "13b-drittland-7": "Dienstleistung von außerhalb der EU: Du schuldest 7 % (§ 13b)",
  "eu-erwerb-19": "Ware aus dem EU-Ausland: Du schuldest 19 %",
  "eu-erwerb-7": "Ware aus dem EU-Ausland: Du schuldest 7 %",
};
