import type { Tag } from "../../gemeinsam/datum.ts";
import type { Cent } from "../../gemeinsam/geld.ts";
import type { Menge } from "../../krypto/format.ts";

/** Fälle im Depot außerhalb des Umfangs. Jeder muss ausdrücklich mit false verneint werden. */
export const DEPOT_AUSSCHLUESSE = {
  finanzunternehmen: "Depot: Die Gesellschaft ist Bank, Wertpapierinstitut oder gehört solchen Instituten zu mehr als 50 %, oder das ist unklar. Gewinne mit Aktien sind dann vielleicht voll steuerpflichtig (§ 8b Abs. 7 KStG).",
  zehnProzent: "Depot: Der Gesellschaft gehören 10 % oder mehr an einer Aktiengesellschaft aus dem Depot.",
  kredit: "Depot: Kredit auf das Depot, auch ein überzogenes Verrechnungskonto.",
  derivate: "Depot: Optionen, Futures, CFDs, Zertifikate, Leerverkäufe oder verliehene Wertpapiere.",
  fremdwaehrung: "Depot: Guthaben in fremder Währung am Jahresende oder Gewinne und Verluste aus dem Umtausch.",
  kapitalmassnahmen: "Depot: Aktiensplit, Bezugsrechte, Abspaltung, Fusion, Dividende in Aktien, Verschmelzung von Fonds, Rückzahlung von Kapital oder Dividende aus dem Einlagekonto.",
  reit: "Depot: Anteile an REITs. Für sie gilt die Steuerbefreiung für Aktien nicht (§ 19 Abs. 3 REITG).",
  sonderfonds: "Depot: Spezialfonds, geschlossene Fonds, Fonds als Personengesellschaft, vor 2018 gekaufte Fondsanteile oder ein Fonds, dessen Art sich geändert hat (§ 22 InvStG).",
  niedrigBesteuert: "Depot: Beteiligung an einer niedrig besteuerten ausländischen Gesellschaft, für die das Außensteuergesetz gilt.",
  besondereAnleihen: "Depot: Anleihen ohne laufende Zinsen, Wandelanleihen, Anleihen mit Index oder in fremder Währung, oder der Schuldner kann vielleicht nicht zahlen.",
  besondereKryptovorgaenge: "Depot: Staking, Lending, Mining, Airdrops, Tausch von Kryptowerten gegeneinander, NFTs oder Gebühren, die in Kryptowerten gezahlt wurden.",
  nahestehende: "Depot: Kauf oder Verkauf mit dem Gesellschafter oder anderen nahestehenden Personen.",
  umwidmung: "Depot: Wertpapiere, die zwischen Anlagevermögen und Umlaufvermögen gewechselt haben.",
  besondereHerkunft: "Depot: Wertpapiere aus einer Einlage, Einbringung oder Umwandlung, eine übertragene Rücklage nach § 6b EStG oder eine frühere Abschreibung auf Aktien, die die Steuer gemindert hat.",
} as const;
export type DepotAusschluss = keyof typeof DEPOT_AUSSCHLUESSE;

export const WERTPAPIERARTEN = ["aktie", "fonds", "anleihe", "krypto"] as const;
export type Wertpapierart = (typeof WERTPAPIERARTEN)[number];

/** Anlage: soll dauerhaft bleiben (§ 247 Abs. 2 HGB). Umlauf: alles andere. */
export const ZUORDNUNGEN = ["anlage", "umlauf"] as const;
export type Zuordnung = (typeof ZUORDNUNGEN)[number];

export const FONDSARTEN = ["aktienfonds", "mischfonds", "immobilienfonds", "auslands-immobilienfonds", "sonstiger-fonds"] as const;
export type Fondsart = (typeof FONDSARTEN)[number];

/** Bestand am 1. Januar, wie im Abschluss des Vorjahres */
export interface Depotbestand {
  menge: Menge;
  /** Mit Kaufnebenkosten, ohne Abschreibungen */
  anschaffungskosten: Cent;
  /** Davon Gebühren beim Kauf */
  nebenkosten: Cent;
  handelswert: Cent;
  steuerwert: Cent;
  /** Fonds: schon versteuerte, noch nicht verrechnete Vorabpauschalen */
  vorabpauschalen: Cent;
  /** Anleihe: Zinsen für das Vorjahr, die erst später gezahlt werden */
  stueckzinsen: Cent;
}

/** Kurse und Käufe des Vorjahres für die Vorabpauschale. Preise und Ausschüttung in Euro je Anteil. */
export interface Fondsvorjahr {
  preisAnfang: Menge;
  preisEnde: Menge;
  ausschuettung: Menge;
  /** Im Vorjahr gekaufte Anteile, die am 31.12. noch da waren */
  zukaeufe: { monat: number; menge: Menge }[];
  kapitalertragsteuer: Cent;
  solidaritaetszuschlag: Cent;
  /** Abrechnung der Bank über die Vorabpauschale */
  beleg: string | null;
}

/** Werte am 31.12. null: nicht angegeben. Was nötig ist, prüft die Berechnung. */
export interface Depotschluss {
  menge: Menge;
  kurswert: Cent;
  stueckzinsen: Cent;
  /** Anlagevermögen unter Buchwert: Bleibt es voraussichtlich dabei? */
  dauerhaft: boolean | null;
  steuerlicheAbschreibung: boolean | null;
  /** Was ein Kauf zu diesem Kurs an Gebühren kosten würde */
  nebenkosten: Cent | null;
  mehrAlsHaelfteAktien: boolean | null;
}

export interface Wertpapier {
  name: string;
  art: Wertpapierart;
  zuordnung: Zuordnung;
  /** Nur Aktien: Sitz der Gesellschaft, z. B. "DE" */
  land: string | null;
  fondsart: Fondsart | null;
  /** Nur Kryptowerte: Lässt sich bei einem Verkauf sagen, welcher Kauf verkauft wurde? */
  kaeufeZuordenbar: boolean;
  anfang: Depotbestand | null;
  vorjahr: Fondsvorjahr | null;
  ende: Depotschluss | null;
}

interface Basis {
  datum: Tag;
  wertpapier: string;
  /** Dateiname der Abrechnung */
  beleg: string;
}

interface Steuerabzug {
  kapitalertragsteuer: Cent;
  solidaritaetszuschlag: Cent;
}

export type Depotbewegung = Basis & (
  | { art: "kauf" | "verkauf"; menge: Menge; kurswert: Cent; gebuehren: Cent; stueckzinsen: Cent }
  | ({ art: "dividende"; betrag: Cent; quellensteuer: Cent; anrechenbar: Cent; erstattungsanspruch: Cent; seitEinemJahr: boolean | null } & Steuerabzug)
  | ({ art: "ausschuettung" | "zinsen"; betrag: Cent } & Steuerabzug)
  | { art: "gebuehr"; betrag: Cent }
  | { art: "quellensteuer-erstattung"; betrag: Cent }
);
export const DEPOTBEWEGUNGEN = ["kauf", "verkauf", "dividende", "ausschuettung", "zinsen", "gebuehr", "quellensteuer-erstattung"] as const satisfies readonly Depotbewegung["art"][];

/** Wie das Depot in der Handelsbilanz bewertet ist, für den Anhang. Nur was es gibt. */
export function depotbewertung({ wertpapiere }: Pick<Depot, "wertpapiere">): string[] {
  const hat = (zuordnung: Zuordnung): boolean => wertpapiere.some((w) => w.zuordnung === zuordnung && w.ende !== null);
  return [
    ...(hat("anlage") ? ["Wertpapiere und Kryptowerte im Anlagevermögen: durchschnittliche Anschaffungskosten, bei voraussichtlich dauernder Wertminderung der niedrigere Kurswert"] : []),
    ...(hat("umlauf") ? ["Wertpapiere und Kryptowerte im Umlaufvermögen: durchschnittliche Anschaffungskosten oder der niedrigere Kurswert am 31.12."] : []),
  ];
}

export interface Depot {
  wertpapiere: Wertpapier[];
  bewegungen: Depotbewegung[];
}
