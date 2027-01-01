import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";

export const KRYPTO_FORMAT = "steuern-krypto/1";

/** Menge in Einheiten der 18. Nachkommastelle. Nie als Kommazahl, sonst gehen kleinste Mengen verloren. */
export type Menge = bigint;

export const KRYPTO_METHODEN = ["fifo", "durchschnitt"] as const;
export type Kryptomethode = (typeof KRYPTO_METHODEN)[number];

export const ZUFLUSSQUELLEN = ["staking", "lending", "airdrop-mit-leistung"] as const;
export type Zuflussquelle = (typeof ZUFLUSSQUELLEN)[number];

/** Diese Fälle fragt die Datei ab. Trifft einer zu, bricht das Programm ab. */
export const KRYPTO_AUSSCHLUESSE = {
  gewerblich: "Handel, der gewerblich sein kann, z. B. sehr häufig, mit Kredit oder für andere",
  betriebsvermoegen: "Kryptowerte, die zu einer Firma gehören",
  blockerstellung: "Mining, Forging, eigener Validator oder Masternode",
  termingeschaefte: "Futures, Optionen, Hebel- oder Margin-Handel, Leerverkäufe",
  defi: "Liquiditätspools, verpackte Kryptowerte (Wrapping), geliehene Kryptowerte",
  andereToken: "NFT, Utility-Token, Wertpapier-Token oder Kryptowerte aus einem ICO",
  hardFork: "Kryptowerte aus einem Hard Fork, oder ein Hard Fork bei deinem Bestand",
  geschenktOderGeerbt: "Geschenkte, verschenkte, geerbte, gestohlene oder verlorene Kryptowerte",
  airdropOhneLeistung: "Airdrop, für den du nichts getan hast",
  einzelzuordnung: "Verkäufe, die du einzeln bestimmten Käufen zuordnen willst",
  wohnsitzAusland: "Wohnsitz in den Jahren der Datei ganz oder zeitweise im Ausland",
} as const;
export type Kryptoausschluss = keyof typeof KRYPTO_AUSSCHLUESSE;

export const KRYPTO_NICHT_UNTERSTUETZT: readonly string[] = [
  "Verkäufe ab 2027, solange die geplante Änderung des Gesetzes nicht entschieden ist",
  "Verrechnung mit Verlusten aus anderen Jahren",
  "Die Einkommensteuer selbst. Dieser Befehl nennt nur, welcher Betrag zu versteuern ist, die Steuer rechnet „est“ mit dieser Datei",
  "Gemeinsame Wallets mehrerer Personen. Jede Person braucht eine eigene Datei",
  "Zeilen der Anlage SO",
];

interface Basis { am: Tag; wallet: string; wert: string; menge: Menge }

export type Kryptobewegung =
  | (Basis & { art: "kauf"; kaufpreis: Cent; gebuehr: Cent })
  | (Basis & { art: "verkauf"; erloes: Cent; gebuehr: Cent })
  /** Ware oder Dienstleistung mit Krypto bezahlt */
  | (Basis & { art: "zahlung"; entgelt: Cent; gebuehr: Cent })
  /** In Krypto bezahlte Netz- oder Handelsgebühr */
  | (Basis & { art: "gebuehr"; marktwert: Cent })
  | (Basis & { art: "tausch"; bekommenWert: string; bekommenMenge: Menge; marktwertGegeben: Cent; marktwertBekommen: Cent | null; gebuehrVerkauf: Cent; gebuehrKauf: Cent })
  | (Basis & { art: "umbuchung"; nach: string })
  | (Basis & { art: "zufluss"; quelle: Zuflussquelle; marktwert: Cent });

export interface Kryptojahr {
  jahr: number;
  /** Gewinn oder Verlust aus allen anderen privaten Veräußerungsgeschäften des Jahres */
  andereVeraeusserungen: Cent;
  /** Überschuss aus allen anderen Leistungen nach § 22 Nr. 3 EStG */
  andereLeistungen: Cent;
  werbungskostenZufluesse: Cent;
}

export interface Kryptodatei {
  name: string;
  methode: Kryptomethode;
  /** Bei der Umbuchung eines Teils gehen die zuerst gekauften Einheiten mit. So will es der Mensch rechnen, für die ganze Datei. */
  aeltesteBestaetigt: boolean;
  jahre: readonly Kryptojahr[];
  bewegungen: readonly Kryptobewegung[];
}
