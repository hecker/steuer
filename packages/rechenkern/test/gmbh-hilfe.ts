import { GMBH_AUSSCHLUESSE, type Gmbhabschluss, berechneGmbh, leseAbschlussangaben, leseBuchhaltung } from "../src/index.ts";
import { datei } from "./hilfe.ts";

type Felder = Record<string, unknown>;

export const FIRMA: Felder = { name: "Test GmbH (erfunden)", rechtsform: "gmbh", umsatzsteuer: "soll", voranmeldung: "quartal", gruendung: "2020-01-01", umsatzsteuerSeit: "immer" };
export const SALDEN: Felder = { "1500": "30000,00", "2000": "25000,00", "2020": "5000,00" };
export const VORJAHR: Felder = { salden: SALDEN, verlustvortragKoerperschaftsteuer: "0,00", verlustvortragGewerbesteuer: "0,00", einlagekonto: "0,00", umsatz: "0,00", arbeitnehmer: 0, abgegrenzt: [] };

/** `bank`: Stand am 31.12., muss zu den Buchungen passen */
export function angaben(bank: string, rest: Felder = {}, vorjahr: Felder = {}): string {
  return JSON.stringify({
    format: "steuern-abschluss/1", jahr: 2026, sitz: "Berlin", hebesatz: 400, arbeitnehmer: 0,
    ausschluss: Object.fromEntries(Object.keys(GMBH_AUSSCHLUESSE).map((k) => [k, false])),
    vorjahr: { ...VORJAHR, stammkapitalLautVertrag: ((vorjahr["salden"] ?? SALDEN) as Felder)["2000"], ...vorjahr }, geldkonten: [{ name: "Bank", jahresende: bank }],
    vorraete: "0,00", sozialabgaben: "0,00", abgrenzungen: [], rueckstellungen: [], darlehen: [], steuern: [], ...rest,
  });
}
export const rechne = (buchungen: Felder[], a: string, firma: Felder = {}, jahr = 2026): Gmbhabschluss =>
  berechneGmbh(leseBuchhaltung(datei(jahr, { ...FIRMA, ...firma }, buchungen)).buchhaltung, leseAbschlussangaben(a));
