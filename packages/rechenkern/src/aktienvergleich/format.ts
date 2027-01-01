import type { Cent } from "../gemeinsam/geld.ts";
import type { Prozent } from "../holding/format.ts";

export const AKTIENVERGLEICH_FORMAT = "steuern-aktienvergleich/1";

/** Diese Fälle fragt die Datei ab. Trifft einer zu, bricht das Programm ab. */
export const AKTIEN_AUSSCHLUESSE = {
  fonds: "Fonds und ETF. Für sie gilt das Investmentsteuergesetz mit eigenen Sätzen",
  auslaendischeAktien: "Aktien ausländischer Firmen, bei denen ein anderer Staat Steuern auf die Dividende einbehält",
  keineAktien: "Anleihen, Zertifikate, Optionen, Edelmetalle oder Krypto statt Aktien",
  finanzunternehmen: "Eine Holding, die Banken oder Finanzdienstleistern gehört oder selbst eine Bank oder ein Finanzdienstleister ist (§ 8b Abs. 7 KStG)",
  andereEinkuenfteHolding: "Andere Einnahmen, Verluste oder Kosten der Holding als in dieser Datei",
  geldAusEigenerGmbh: "Geld, das noch in einer eigenen GmbH liegt und erst ausgeschüttet werden müsste",
  kredit: "Aktienkauf auf Kredit",
  kirchensteuer: "Kirchensteuer",
  andereVerluste: "Verluste aus früheren Jahren oder aus anderen Geldanlagen",
  wegzug: "Wohnsitz oder Holding außerhalb Deutschlands, oder ein geplanter Wegzug",
} as const;
export type Aktienausschluss = keyof typeof AKTIEN_AUSSCHLUESSE;

export const AKTIEN_NICHT_UNTERSTUETZT: readonly string[] = [
  "Beteiligungen ab 1 % an einer Firma, auch nur für kurze Zeit. Privat gilt dann § 17 EStG",
  "Teileinkünfteverfahren und Günstigerprüfung mit dem persönlichen Steuersatz. Beides kann weniger Steuer bedeuten",
  "Verkäufe vor dem letzten Jahr, Umschichtungen und Teilverkäufe",
  "Gebühren für Kauf, Verkauf und Depot",
  "Besonderheiten der UG, z. B. ihre Pflicht zur Rücklage",
  "Andere Gründe für oder gegen eine Holding, z. B. Haftung, Erbschaft, Aufwand und Kosten der Auflösung",
];

export interface Aktienvergleichsdatei {
  name: string;
  startjahr: number;
  jahre: number;
  /** Eigenes, schon versteuertes Geld. Privat angelegt oder als Einlage in die Holding */
  anlagebetrag: Cent;
  /** Annahmen je Jahr, als Anteil am Wert zu Jahresbeginn */
  dividende: Prozent;
  kursentwicklung: number;
  hebesatz: number;
  laufendeKosten: Cent;
  gruendungskosten: Cent;
  freierPauschbetrag: Cent;
}
