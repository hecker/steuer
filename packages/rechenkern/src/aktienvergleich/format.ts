import type { Cent } from "../gemeinsam/geld.ts";
import type { Prozent } from "../holding/format.ts";

export const AKTIENVERGLEICH_FORMAT = "steuern-aktienvergleich/1";

/** Diese Fälle fragt die Datei ab. Trifft einer zu, bricht das Programm ab. */
/** Nur bei deutschen Aktien. Andere Anlagen haben eigene Fragen in ANLAGE_AUSSCHLUESSE. */
export const AKTIEN_DEUTSCH_AUSSCHLUESSE = {
  fonds: "Fonds und ETF. Für sie gilt das Investmentsteuergesetz mit eigenen Sätzen",
  auslaendischeAktien: "Aktien ausländischer Firmen, bei denen ein anderer Staat Steuern auf die Dividende einbehält",
  keineAktien: "Anleihen, Zertifikate, Optionen, Edelmetalle oder Krypto statt Aktien",
} as const;
export const AKTIEN_IMMER_AUSSCHLUESSE = {
  finanzunternehmen: "Eine Holding, die Banken oder Finanzdienstleistern gehört oder selbst eine Bank oder ein Finanzdienstleister ist (§ 8b Abs. 7 KStG)",
  andereEinkuenfteHolding: "Andere Einnahmen, Verluste oder Kosten der Holding als in dieser Datei",
  geldAusEigenerGmbh: "Geld, das noch in einer eigenen GmbH liegt und erst ausgeschüttet werden müsste. Geld, das schon in der Holding liegt, geht mit \"herkunft\": \"holding\"",
  kredit: "Aktienkauf auf Kredit",
  kirchensteuer: "Kirchensteuer",
  andereVerluste: "Verluste aus früheren Jahren oder aus anderen Geldanlagen",
  wegzug: "Wohnsitz oder Holding außerhalb Deutschlands, oder ein geplanter Wegzug",
} as const;
export const AKTIEN_AUSSCHLUESSE = { ...AKTIEN_DEUTSCH_AUSSCHLUESSE, ...AKTIEN_IMMER_AUSSCHLUESSE } as const;
export type Aktienausschluss = keyof typeof AKTIEN_AUSSCHLUESSE;

export const ANLAGEARTEN = ["aktien", "auslaendische-aktien", "aktienfonds", "mischfonds", "bitcoin"] as const;
export type Anlageart = (typeof ANLAGEARTEN)[number];

/** Diese Fragen gibt es nur bei der genannten Anlage. Sie ersetzen dort „fonds“, „auslaendischeAktien“ und „keineAktien“. */
const FONDSFRAGEN = {
  besondererFonds: "Immobilienfonds, andere Fonds ohne feste Aktienquote, Spezialfonds, geschlossene Fonds oder ein Fonds, dessen Art nicht belegt ist",
} as const;
export const ANLAGE_AUSSCHLUESSE = {
  aktien: {},
  "auslaendische-aktien": {
    besondereGesellschaft: "REITs, Fonds, Aktien aus mehreren Ländern mit verschiedenen Sätzen oder eine niedrig besteuerte Gesellschaft, für die das Außensteuergesetz gilt",
  },
  aktienfonds: FONDSFRAGEN,
  mischfonds: FONDSFRAGEN,
  bitcoin: {
    andereKryptovorgaenge: "Staking, Lending, Mining, Tausch in andere Kryptowerte, Bitcoin-Zertifikate oder andere private Verkäufe im selben Jahr (§ 23 EStG)",
  },
} as const satisfies Record<Anlageart, Record<string, string>>;

export const AKTIEN_NICHT_UNTERSTUETZT: readonly string[] = [
  "Beteiligungen ab 1 % an einer Firma, auch nur für kurze Zeit. Privat gilt dann § 17 EStG",
  "Teileinkünfteverfahren und Günstigerprüfung mit dem persönlichen Steuersatz. Beides kann weniger Steuer bedeuten",
  "Verkäufe vor dem letzten Jahr, Umschichtungen und Teilverkäufe",
  "Gebühren für Kauf, Verkauf und Depot",
  "Besonderheiten der UG, z. B. ihre Pflicht zur Rücklage",
  "Andere Gründe für oder gegen eine Holding, z. B. Haftung, Erbschaft, Aufwand und Kosten der Auflösung",
];

/** Kommt nur bei Fonds, ausländischen Aktien, Bitcoin und Geld aus der Holding dazu. */
export const ANLAGE_NICHT_UNTERSTUETZT: readonly string[] = [
  "Abzug statt Anrechnung ausländischer Steuer und ihre Erstattung durch das andere Land",
  "Wechselkurse, Kosten in Kryptowerten, Kauf und Verkauf von Fonds oder Bitcoin während der Laufzeit",
  "Steuerliche Abschreibungen der Holding auf gefallene Kurse vor dem Verkauf",
];

export type Vergleichsanlage =
  | { art: "aktien" }
  | { art: "auslaendische-aktien"; quellensteuer: Prozent; anrechenbar: Prozent }
  | { art: "aktienfonds" | "mischfonds"; basiszins: number }
  | { art: "bitcoin"; steuersatz: Prozent };

/** Wo das Geld zu Beginn liegt. „holding“: als Gewinn in der Holding, privat kommt es erst nach einer Ausschüttung an. */
export const GELDHERKUNFT = ["privat", "holding"] as const;
export type Geldherkunft = (typeof GELDHERKUNFT)[number];

export interface Aktienvergleichsdatei {
  name: string;
  startjahr: number;
  jahre: number;
  anlage: Vergleichsanlage;
  herkunft: Geldherkunft;
  /** Bei Herkunft „privat“ eigenes, schon versteuertes Geld: privat angelegt oder als Einlage in die Holding */
  anlagebetrag: Cent;
  /** Annahmen je Jahr, als Anteil am Wert zu Jahresbeginn */
  dividende: Prozent;
  kursentwicklung: number;
  hebesatz: number;
  laufendeKosten: Cent;
  /** Teil der laufenden Kosten, der direkt am Fonds hängt (§ 21 InvStG) */
  davonFuerFonds: Cent;
  gruendungskosten: Cent;
  freierPauschbetrag: Cent;
  /** Persönlicher Satz mit Soli für einen Verlust mit der Holding. null: nicht angegeben */
  steuersatzVerlust: Prozent | null;
}
