/** Einzige Stelle, aus der README, Befehle, App und Freigaben nehmen, was das Programm kann und was nicht. */
import { NICHT_UNTERSTUETZT } from "./euer/euer.ts";
import { unterstuetzteJahre } from "./gemeinsam/wissen.ts";
import { HOLDING_NICHT_UNTERSTUETZT } from "./holding/abschluss.ts";
import { AUSSCHLUESSE } from "./holding/format.ts";
import { USTVA_NICHT_UNTERSTUETZT } from "./umsatzsteuer/voranmeldung.ts";

export interface Umfang {
  titel: string;
  fuerWen: string;
  jahre: readonly number[];
  /** Erkennt das Programm nicht immer selbst */
  nichtUnterstuetzt: readonly string[];
  /** Danach fragt das Programm und bricht ab */
  ausschluesse: readonly string[];
}

export const umfang = (): readonly Umfang[] => [
  {
    titel: "Umsatzsteuer-Voranmeldung",
    fuerWen: "Einzelunternehmen, Freiberufler, UG, GmbH, Kleinunternehmer",
    jahre: unterstuetzteJahre("umsatzsteuer"),
    nichtUnterstuetzt: USTVA_NICHT_UNTERSTUETZT,
    ausschluesse: [],
  },
  {
    titel: "EÜR (Gewinn für das Finanzamt)",
    fuerWen: "Einzelunternehmen und Freiberufler",
    jahre: unterstuetzteJahre("euer"),
    nichtUnterstuetzt: NICHT_UNTERSTUETZT,
    ausschluesse: [],
  },
  {
    titel: "Jahresabschluss kleine Holding mit Körperschaft- und Gewerbesteuer",
    fuerWen: "GmbH und UG mit Beteiligungen, einem Gesellschafter, ohne Angestellte und Umsätze",
    jahre: unterstuetzteJahre("jahresabschluss"),
    nichtUnterstuetzt: HOLDING_NICHT_UNTERSTUETZT,
    ausschluesse: Object.values(AUSSCHLUESSE),
  },
];

export const NIE_ENTHALTEN: readonly string[] = [
  "Einkommensteuererklärung, Umsatzsteuer-Jahreserklärung, Lohnsteuer",
  "Zusammenfassende Meldung, Antrag auf Dauerfristverlängerung mit Sondervorauszahlung",
  "Bilanz, Körperschaft- und Gewerbesteuer für Firmen, die keine kleine Holding sind",
  "Personengesellschaften, z. B. GbR",
  "Versand an das Finanzamt, E-Bilanz-Datei",
];
