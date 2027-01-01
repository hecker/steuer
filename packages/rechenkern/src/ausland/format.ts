/** Die Auslandsdatei: Einkünfte aus dem Ausland für die Einkommensteuer und die Anlage AUS, ein Jahr, alle Personen der Erklärung. */
import type { Cent } from "../gemeinsam/geld.ts";

export const AUSLAND_FORMAT = "steuern-ausland/1";

/** Jede Frage braucht ein Ja oder Nein, ein true bricht ab. Bei einer gemeinsamen Erklärung gelten sie für beide. */
export const AUSLAND_AUSSCHLUESSE = {
  umzug: "Jemand von euch ist in diesem Jahr nach Deutschland gezogen oder weggezogen, oder hatte auch im Ausland eine Wohnung zur eigenen Nutzung.",
  lohn: "Jemand hat im Ausland als Angestellter gearbeitet oder Lohn aus dem Ausland bekommen (Anlage N-AUS).",
  betrieb: "Jemand hat im Ausland ein Gewerbe, ein festes Büro oder eine Betriebsstätte, oder ist an einer ausländischen Gesellschaft mit mindestens 1 % oder als Mitunternehmer beteiligt.",
  lizenzen: "Kunden oder Plattformen im Ausland haben von Honoraren oder Lizenzen Steuer einbehalten, und mit diesem Staat gibt es ein Doppelbesteuerungsabkommen.",
  kapital: "Es gibt Zinsen, Dividenden oder Kursgewinne aus dem Ausland, die nicht in der Datei zur Anlage KAP stehen.",
  rente: "Jemand bekommt eine Rente oder Pension aus dem Ausland.",
  verkauf: "Jemand hat eine Immobilie im Ausland verkauft, oder ein Objekt wurde nicht das ganze Jahr nur zum Wohnen vermietet, sondern z. B. als Ferienwohnung.",
  familienstiftung: "Jemand ist Stifter oder Begünstigter einer ausländischen Familienstiftung oder eines Trusts.",
  verlustVorjahre: "Aus früheren Jahren gibt es einen noch nicht verrechneten Verlust aus einem Staat außerhalb der EU (§ 2a EStG).",
  anderesJahr: "Die ausländische Steuer gehört ganz oder zum Teil zu Einkünften eines anderen Jahres.",
  pauschal: "Du willst die ausländischen Einkünfte pauschal mit 25 % versteuern (§ 34c Abs. 5 EStG) oder eine fiktive Steuer anrechnen.",
  andersBehandelt: "Der andere Staat lässt die Einkünfte wegen des Abkommens frei, besteuert sie nur ermäßigt oder ordnet sie anders ein als Deutschland.",
  usBuerger: "Jemand ist Staatsbürger der USA oder hat eine Green Card.",
} as const;
export type AuslandAusschluss = keyof typeof AUSLAND_AUSSCHLUESSE;

export const AUSLAND_ARTEN = ["vermietung", "freiberuflich"] as const;
export const BEHANDLUNGEN = ["anrechnung", "abzug"] as const;
export type Behandlung = (typeof BEHANDLUNGEN)[number];

export interface Auslandseinkunft {
  /** Name wie in der Einkommensteuerdatei */
  person: string;
  art: (typeof AUSLAND_ARTEN)[number];
  staat: string;
  /** vermietung: „objekt“ aus der Vermietungsdatei. freiberuflich: wofür, z. B. der Auftrag */
  text: string;
  /** Der andere Staat besteuert die Einkünfte nach seinem Recht. */
  besteuert: boolean;
  /** Nur freiberuflich: Teil des Gewinns in der Buchungsdatei, mit allen Kosten, die damit zusammenhängen */
  gewinnCent: Cent;
  /** Festgesetzt, gezahlt und ohne Anspruch auf Ermäßigung. 0 bei Freistellung */
  steuerCent: Cent;
  /** null bei Freistellung */
  behandlung: Behandlung | null;
}

export interface Auslandsangaben {
  jahr: number;
  einkuenfte: Auslandseinkunft[];
}
