/** Alles zusammen für `datev-lesen`: Dateien der Kanzlei lesen, summieren und mit Saldenliste und eigenen Büchern vergleichen. */
import type { Tag } from "../gemeinsam/datum.ts";
import { type Stapelvergleich, vergleicheStapel } from "./abgleich.ts";
import { type Auswertung, werteStapelAus } from "./auswertung.ts";
import type { DoppelteZeile, Kanzleidateien } from "./einlesen.ts";
import type { Stapelquelle } from "./format.ts";
import type { Datevzuordnung } from "./zuordnung.ts";

export interface Datevlesung extends Omit<Auswertung, "bewegungen"> {
  art: "datev-lesen";
  jahr: number;
  stapel: { datei: string; bezeichnung: string; von: Tag; bis: Tag; abschluss: boolean; formatversion: number; buchungen: number }[];
  ueberschneidungen: string[];
  /** Zählen trotzdem in allen Summen, denn es können zwei echte Buchungen sein */
  doppelt: DoppelteZeile[];
  /** Davon verstanden und in den Summen */
  gebucht: number;
  /** null: keine eigene Datei angegeben */
  vergleich: Stapelvergleich | null;
  nichtUnterstuetzt: readonly string[];
}

export const DATEV_LESEN_NICHT_UNTERSTUETZT: readonly string[] = [
  "Mit echten Dateien aus einer Kanzlei haben wir es nicht ausprobiert, nur mit den öffentlichen Musterdaten von DATEV und mit eigenen Dateien",
  "Aus dem Stapel deine Buchungsdatei, Abschlussdatei oder Steuererklärung machen. Er sagt nicht, welcher Steuerfall es war, und enthält keine Belege",
  "Was Konten und Steuerschlüssel der Kanzlei bedeuten. Das sagt die Kanzlei, das Programm prüft es nicht",
  "Buchungen mit Skonto in derselben Zeile, Anzahlungen mit eigener Steuerfunktion, § 13b UStG und EU-Käufe über Schlüssel, Steuersätze anderer Länder, Schlüssel 49 und Beträge in fremder Währung ohne Eurobetrag. Sie werden einzeln genannt und zählen nicht mit",
  "Wirtschaftsjahre, die nicht am 31. Dezember enden, und Stapel nur für Steuerbilanz oder Handelsbilanz",
  "Andere Arten des DATEV-Formats, z. B. Stammdaten von Kunden, wiederkehrende Buchungen und Zahlungsbedingungen",
  "Offene Posten, Kostenstellen und Bilder der Belege",
  "Anfangswerte für die EÜR. Anfangswerte für GmbH, UG und Holding kommen nur, wenn das ganze Jahr da ist und die Saldenliste der Kanzlei genau passt",
];

export function leseKanzleibuchungen(dateien: Kanzleidateien, z: Datevzuordnung, eigene: Stapelquelle | null): Datevlesung {
  const { bewegungen, ...a } = werteStapelAus(dateien, z);
  const vergleich = eigene === null ? null : vergleicheStapel(bewegungen, dateien.stapel, z, eigene);
  return {
    art: "datev-lesen", jahr: z.jahr, gebucht: bewegungen.length, vergleich, ...a, ueberschneidungen: dateien.ueberschneidungen, doppelt: dateien.doppelt,
    stapel: dateien.stapel.map(({ datei, bezeichnung, von, bis, abschluss, formatversion, zeilen }) => ({ datei, bezeichnung, von, bis, abschluss, formatversion, buchungen: zeilen.length })),
    nichtUnterstuetzt: DATEV_LESEN_NICHT_UNTERSTUETZT,
  };
}
