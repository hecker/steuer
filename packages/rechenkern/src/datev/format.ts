import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";

export const DATEV_FORMAT = "datevangaben/1";

export const KONTENRAHMEN = ["SKR03", "SKR04", "anderer"] as const;

export interface Zielkonto {
  /** Kontonummer der Kanzlei, mit genau so vielen Stellen wie `sachkontenlaenge` */
  konto: string;
  /** true: Das Konto rechnet in DATEV die Umsatzsteuer selbst aus dem Betrag heraus. null: Die Kanzlei hat es noch nicht gesagt */
  automatik: boolean | null;
}

/** Was nur die Kanzlei weiß. Das Programm schlägt keine Nummern vor. */
export interface DatevAngaben {
  beraternummer: number;
  mandantennummer: number;
  kontenrahmen: (typeof KONTENRAHMEN)[number];
  sachkontenlaenge: number;
  /** Konto des Programms zu Konto der Kanzlei */
  konten: ReadonlyMap<string, Zielkonto>;
}

export interface Stapelkonto {
  konto: string;
  name: string;
  /** Laut Saldenliste oder EÜR, ohne Anfangswerte */
  sollCent: Cent;
  habenCent: Cent;
}

export interface Stapelsatz {
  datum: Tag;
  soll: string;
  haben: string;
  betragCent: Cent;
  text: string;
  /** Kennung der Buchung in der Datei, leer bei berechneten Buchungen */
  id: string;
  beleg: string | null;
  abschluss: boolean;
}

/** Was im Ergebnis steht, aber nicht im Stapel. Die Kanzlei muss es selbst buchen. */
export interface Fehlposten {
  name: string;
  betragCent: Cent;
  grund: string;
  ids: string[];
}

/** Einkauf nach § 13b UStG oder aus einem anderen EU-Land: Steuer, die nicht im Stapel steht */
export interface SelbstGeschuldet {
  id: string;
  text: string;
  /** Tag, der den Zeitraum der Voranmeldung bestimmt. null: noch nicht entstanden */
  datum: Tag | null;
  steuerCent: Cent;
  /** Davon als Vorsteuer abziehbar */
  vorsteuerCent: Cent;
  /** Gehört zur privaten Vermietung, nicht zum Betrieb */
  vermietung: boolean;
}

/** Alle Buchungen eines Jahres, bevor sie Konten der Kanzlei bekommen */
export interface Stapelquelle {
  art: "euer" | "gmbh" | "holding";
  jahr: number;
  firma: string;
  /** Letzter Tag, bis zu dem gebucht ist */
  stand: Tag;
  zwischenstand: boolean;
  konten: Stapelkonto[];
  saetze: Stapelsatz[];
  fehlt: Fehlposten[];
  selbstGeschuldet: SelbstGeschuldet[];
  hinweise: string[];
  /** Was im Ergebnis noch nicht passt. Solange etwas darin steht, ist der Stapel vorläufig. */
  offen: string[];
}

export interface Stapelwahl {
  von: Tag;
  bis: Tag;
  /** „2026“, „03/2026“ oder „Q1/2026“ */
  bezeichnung: string;
  /** true: nur die Abschlussbuchungen zum 31.12., sonst alle anderen */
  abschluss: boolean;
}

/** Ein Konto der Kanzlei mit allen eigenen Konten, die dort landen */
export interface Stapelkontrolle {
  ziel: string;
  konten: { konto: string; name: string }[];
  automatik: boolean;
  /** Wieder aus der fertigen Datei gelesen und summiert */
  sollCent: Cent;
  habenCent: Cent;
}

export interface Datevstapel {
  art: "datev";
  jahr: number;
  firma: string;
  von: Tag;
  bis: Tag;
  bezeichnung: string;
  abschluss: boolean;
  /** Warum der Stapel vorläufig ist. Leer: nichts bekannt */
  vorlaeufig: string[];
  buchungen: number;
  summeCent: Cent;
  konten: Stapelkontrolle[];
  fehlt: Fehlposten[];
  /** Nur was in diesem Zeitraum zählt oder im Stapel steht */
  selbstGeschuldet: SelbstGeschuldet[];
  dateiname: string;
  hinweise: string[];
  nichtUnterstuetzt: readonly string[];
}

/** Steht in der Vorschau bei den Hinweisen, deshalb dort nicht noch einmal unter „Nicht unterstützt“. */
export const DATEV_IMPORT = "Import bei DATEV: Wir haben ihn nicht ausprobiert. Die Datei folgt der öffentlichen Beschreibung von DATEV. Lass die Kanzlei zuerst wenige Buchungen in einem Testbestand einlesen, z. B. einen Monat mit --zeitraum, und die Summen je Konto vergleichen";

export const DATEV_NICHT_UNTERSTUETZT: readonly string[] = [
  DATEV_IMPORT,
  "Steuerschlüssel. Umsatzsteuer und Vorsteuer aus Rechnungen stehen als eigene Buchungen auf eigenen Konten. Voranmeldung und Umsatzsteuer-Jahreserklärung lassen sich deshalb in DATEV nicht aus dem Stapel erstellen",
  "Steuer nach § 13b UStG und aus Einkäufen in anderen EU-Ländern bei EÜR, GmbH und UG. Sie steht nicht im Stapel, außer bei GmbH und UG der Teil, der nicht als Vorsteuer abziehbar ist. Das Programm nennt die Buchungen mit Betrag, die Kanzlei bucht die Steuer selbst. Bei der Holding steht sie im Stapel",
  "Ob ein Konto der Kanzlei die Umsatzsteuer selbst berechnet. Das sagt die Kanzlei, das Programm prüft es nicht",
  "Anfangswerte vom 01.01. Die Kanzlei übernimmt sie aus dem Abschluss des Vorjahres. Auch das Jahr der Gründung einer GmbH oder UG",
  "Kontonummern der Kanzlei vorschlagen. Die Zuordnung kommt von der Kanzlei",
  "Eigene Konten je Kunde oder Lieferant, offene Posten, Kostenstellen und Bilder der Belege",
  "Bei der EÜR alles, was keine Zahlung ist, z. B. Abschreibungen, Pauschalen und private Nutzung. Das Programm nennt die Beträge, die Kanzlei bucht sie",
  "Andere Arten des DATEV-Formats, z. B. Stammdaten. Einen Stapel der Kanzlei liest „datev-lesen“",
];
