import type { Cent } from "../gemeinsam/geld.ts";

export const EST_FORMAT = "steuern-einkommensteuer/1";

/** Fälle mit eigenen Regeln. Jede Frage braucht ein Ja oder Nein, „ja“ bricht ab. */
export const EST_AUSSCHLUESSE = {
  partner: "Du warst in diesem Jahr verheiratet oder verpartnert, auch getrennt lebend, oder dein Partner ist in diesem oder im letzten Jahr gestorben.",
  kinder: "Du hast Kinder, für die es Kindergeld oder einen Freibetrag gibt, oder du bist alleinerziehend.",
  ausland: "Du hast nicht das ganze Jahr in Deutschland gewohnt, oder du hattest Einkünfte aus dem Ausland oder dort Steuer gezahlt.",
  lohn: "Du hattest Lohn, Gehalt oder eine Pension. Ein Minijob, den der Arbeitgeber pauschal versteuert, zählt nicht.",
  rente: "Du hast eine Rente oder Leistungen aus Riester, Basisrente oder betrieblicher Altersversorgung bekommen.",
  vermietung: "Du hattest Einnahmen oder Kosten aus Vermietung und Verpachtung.",
  kapital: "Du hattest Zinsen, Dividenden oder Kursgewinne ohne Abzug von deutscher Steuer, oder du willst Kapitalerträge in der Erklärung angeben, z. B. um Steuer zurückzubekommen.",
  verkaeufe: "Du hast privat mit Gewinn oder Verlust Kryptowerte, Grundstücke, GmbH-Anteile oder andere Dinge verkauft, oder du hattest weitere sonstige Einkünfte, z. B. aus Staking oder gelegentlicher Vermittlung.",
  weitererBetrieb: "Du hast einen zweiten Betrieb oder eine zweite selbständige Tätigkeit mit eigener Gewinnermittlung, bist an einer Personengesellschaft beteiligt, z. B. GbR, oder betreibst Land- und Forstwirtschaft.",
  betriebsende: "Du hast den Betrieb oder einen Teil davon in diesem Jahr verkauft, verschenkt oder aufgegeben.",
  ersatzleistungen: "Du hast Geld bekommen, das den Steuersatz erhöht, z. B. Arbeitslosengeld, Elterngeld, Krankengeld oder Mutterschaftsgeld.",
  verluste: "Es gibt einen Verlust aus einem anderen Jahr, der hier abgezogen werden soll.",
  alter: "Du bist vor dem 1. Januar dieses Jahres 64 Jahre alt geworden (Altersentlastungsbetrag).",
  belastungen: "Du willst Krankheitskosten, eine Behinderung, Pflege, Unterhalt oder andere außergewöhnliche Belastungen absetzen.",
  haushalt: "Du willst Handwerker, Haushaltshilfen, haushaltsnahe Dienste oder eine energetische Sanierung absetzen.",
  parteispenden: "Du hast an eine Partei, eine Wählervereinigung, in das Vermögen einer Stiftung oder an Empfänger im Ausland gespendet, oder aus einem früheren Jahr ist noch ein Spendenbetrag übrig.",
  riester: "Du zahlst in einen Riester-Vertrag oder ein Altersvorsorgedepot ein und willst das absetzen.",
  kuenstlersozialkasse: "Du bist über die Künstlersozialkasse versichert.",
  zuschuesse: "Jemand zahlt dir einen Zuschuss zur Kranken-, Pflege- oder Rentenversicherung, oder dir wurden Beiträge zur Altersvorsorge erstattet.",
  vorausgezahlt: "Du hast Beiträge zur Kranken- oder Pflegeversicherung für spätere Jahre im Voraus gezahlt.",
  weitereSonderausgaben: "Du willst Kosten für eine eigene Berufsausbildung, Schulgeld, Unterhalt an geschiedene Partner oder Versorgungsleistungen absetzen.",
  steuerabzug: "Von deinen Einnahmen hat jemand Einkommensteuer einbehalten, die angerechnet werden soll, z. B. Bauabzugsteuer.",
  sonderregeln: "Du willst eine Sonderregel nutzen, z. B. für nicht entnommene Gewinne (§ 34a EStG) oder außerordentliche Einkünfte (§ 34 EStG).",
} as const;
export type EstAusschluss = keyof typeof EST_AUSSCHLUESSE;

export type Gewerbesteuerangabe =
  /** Werte aus den Bescheiden */
  | { art: "bescheid"; messbetrag: Cent; zuZahlen: Cent }
  /** Bescheide fehlen noch, aus Gewinn und Hebesatz geschätzt */
  | { art: "hebesatz"; hebesatz: number };

export interface Krankenversicherung {
  art: "gesetzlich" | "privat";
  /** privat: nur der Teil für den Basisschutz */
  beitraege: Cent;
  erstattet: Cent;
  /** Nur gesetzlich: Der Beitrag schließt einen Anspruch auf Krankengeld ein. */
  krankengeld: boolean;
  wahlleistungen: Cent;
}

export interface Einkommensteuerangaben {
  jahr: number;
  kirchensteuerpflichtig: boolean;
  altersvorsorge: { gesetzlicheRente: Cent; versorgungswerk: Cent; basisrente: Cent };
  krankenversicherung: Krankenversicherung;
  pflegeversicherung: { beitraege: Cent; erstattet: Cent };
  /** Andere übernehmen Krankheitskosten, ohne dass dafür Beiträge gezahlt werden (§ 10 Abs. 4 Satz 2 EStG) */
  krankheitskostenAnspruch: boolean;
  weitereVorsorge: { arbeitslosigkeit: Cent; erwerbsunfaehigkeit: Cent; unfallHaftpflichtRisikoleben: Cent };
  spenden: Cent;
  kirchensteuer: { gezahlt: Cent; erstattet: Cent };
  /** null bei Freiberuflern */
  gewerbesteuer: Gewerbesteuerangabe | null;
  vorauszahlungen: { einkommensteuer: Cent; solidaritaetszuschlag: Cent };
}
