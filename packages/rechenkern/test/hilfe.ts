import assert from "node:assert/strict";
import { SteuernFehler, type Euer, type Voranmeldung, berechneEuer, berechneVoranmeldung, leseBuchhaltung } from "../src/index.ts";

type Felder = Record<string, unknown>;

export const IST: Felder = { name: "Test (erfunden)", rechtsform: "einzelunternehmen", umsatzsteuer: "ist", voranmeldung: "quartal" };
export const KLEIN: Felder = { ...IST, umsatzsteuer: "kleinunternehmer", gesamtumsatzVorjahr: "10000,00" };

export const datei = (jahr: number, firma: Felder, buchungen: Felder[]): string =>
  JSON.stringify({ format: "steuern-buchungen/1", jahr, firma, buchungen: buchungen.map((b, i) => ({ id: `b${i + 1}`, text: "Test", ...b })) });

/** Ein Tag für Rechnung, Leistung und Zahlung. */
export const am = (tag: string): Felder => ({ rechnungsdatum: tag, leistungsdatum: tag, zahlungsdatum: tag });
export const einnahme = (steuerfall: string, tag: string, rest: Felder): Felder => ({ art: "einnahme", steuerfall, ...am(tag), ...rest });
export const ausgabe = (steuerfall: string, tag: string, rest: Felder): Felder => ({ art: "ausgabe", kategorie: "uebrige", steuerfall, ...am(tag), ...rest });
export const anlage = (tag: string, rest: Felder): Felder => ({ art: "anlage", gruppe: "buero", steuerfall: "inland-19", ...am(tag), ...rest });

export const ustva = (zeitraum: string, firma: Felder, buchungen: Felder[]): Voranmeldung =>
  berechneVoranmeldung(leseBuchhaltung(datei(Number(zeitraum.slice(0, 4)), firma, buchungen)).buchhaltung, zeitraum);
export const euer = (jahr: number, firma: Felder, buchungen: Felder[]): Euer =>
  berechneEuer(leseBuchhaltung(datei(jahr, firma, buchungen)).buchhaltung);

/** { Kennzahl: Eintrag im Formular } */
export const kz = (v: Voranmeldung): Record<string, string> => Object.fromEntries(v.positionen.map((p) => [p.kennzahl, p.eingabe]));
/** { Kennzahl: Betrag } für Anlage EÜR und AVEÜR, ohne Summen */
export const kzEuer = (e: Euer): Record<string, string> =>
  Object.fromEntries([...e.einnahmen, ...e.ausgaben, ...e.nachrichtlich, ...e.aveuer].map((p) => [p.kennzahl, p.eingabe]));

export function bricht(fn: () => unknown, muster: RegExp): void {
  assert.throws(fn, (f) => f instanceof SteuernFehler && muster.test(f.message) || assert.fail(`Andere Meldung: ${String(f)}`));
}
