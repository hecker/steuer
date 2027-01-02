import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";

export const ANLAGE_R_FORMAT = "steuern-anlage-r/1";

/** Fälle mit eigenen Regeln. Jede Frage braucht ein Ja oder Nein, „ja“ bricht ab. */
export const ANLAGE_R_AUSSCHLUESSE = {
  privateRente: "Rente aus einer privaten Rentenversicherung, private Berufsunfähigkeitsrente oder Rente einer Zusatzversorgung wie VBL oder ZVK. Dort zählt der Ertragsanteil oder eine andere Regel.",
  riesterOderBetrieblich: "Leistungen aus Riester, Pensionskasse, Pensionsfonds oder Direktversicherung (Leistungsmitteilung nach § 22 Nr. 5 EStG, Anlage R-AV/bAV). Eine Betriebsrente auf einer Lohnsteuerbescheinigung gehört in die Datei zur Anlage N und ist hier kein Ja.",
  ausland: "Rente aus dem Ausland oder ein Wohnsitz im Ausland.",
  nachzahlung: "Nachzahlung für mehrere frühere Jahre, Kapitalauszahlung, Abfindung oder Sterbegeld.",
  rueckzahlung: "Du musstest Rente aus einem früheren Jahr zurückzahlen.",
  oeffnungsklausel: "Dein Versorgungsträger hat einen Prozentsatz für die Öffnungsklausel bescheinigt.",
  wiederaufgelebt: "Witwen- oder Witwerrente, die nach dem Ende einer neuen Ehe wieder gezahlt wird.",
  mehrereVorherige: "Einer Rente gingen mehr als eine andere Rente aus derselben Versicherung voraus.",
  versorgungsausgleich: "Die Rente wurde nach dem Beginn wegen einer Scheidung geteilt.",
} as const;
export type AnlageRAusschluss = keyof typeof ANLAGE_R_AUSSCHLUESSE;

/** Alle mit dem Besteuerungsanteil nach § 22 Nr. 1 Satz 3 Buchst. a Doppelbuchst. aa EStG */
export const RENTENARTEN = ["gesetzlich", "landwirtschaft", "versorgungswerk", "basisrente"] as const;

export interface Rente {
  name: string;
  art: (typeof RENTENARTEN)[number];
  beginn: Tag;
  /** Im ganzen Jahr, vor Abzug von Kranken- und Pflegeversicherung, ohne steuerfreie Zuschüsse */
  rentenbetrag: Cent;
  /** Regelmäßige Erhöhungen seit dem Jahr nach dem Beginn, im Rentenbetrag enthalten */
  anpassungsbetrag: Cent;
  /** Frühere Rente aus derselben Versicherung, z. B. Erwerbsminderung vor der Altersrente */
  vorhergehende: { beginn: Tag; ende: Tag } | null;
}

export interface AnlageRAngaben {
  jahr: number;
  name: string;
  renten: Rente[];
  /** Ohne Gewerkschaft */
  werbungskosten: Cent;
  /** Beitrag als Rentner. Darf fehlen */
  gewerkschaft: Cent;
  /** Von der Rente einbehalten oder vom Rententräger dazugezahlt */
  vorsorge: { kranken: Cent; pflege: Cent; erstattet: Cent; zuschuss: Cent };
}
