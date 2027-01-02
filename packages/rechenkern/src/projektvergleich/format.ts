/** Die Datei für den Projektvergleich: dasselbe Projekt selbstständig, in einer neuen Firma, unter der Holding oder in einer vorhandenen GmbH. */
import type { Cent } from "../gemeinsam/geld.ts";
import type { HOLDING_RECHTSFORMEN, Prozent } from "../holding/format.ts";

export const PROJEKTVERGLEICH_FORMAT = "steuern-projektvergleich/1";

/** Jede Frage muss mit true oder false beantwortet sein. Ein true bricht ab. */
export const PROJEKT_AUSSCHLUESSE = {
  kirchensteuer: "Du oder dein Ehepartner zahlen Kirchensteuer.",
  kindSonderfall: "Für ein Kind gibt es nicht das ganze Jahr Kindergeld, es lebt im Ausland, oder Freibeträge für Kinder wurden zwischen den Eltern übertragen.",
  andererBetrieb: "Du oder dein Ehepartner haben schon einen Betrieb, einen freien Beruf oder einen Anteil an einer GbR oder KG.",
  negativeEinkuenfte: "Ohne das Projekt gibt es bei dir oder deinem Ehepartner eine Einkunftsart mit Verlust, z. B. aus Vermietung, oder einen Verlust aus früheren Jahren.",
  andereKapitalertraege: "Es gibt andere Zinsen, Dividenden oder Gewinne aus Geldanlagen über dem Sparer-Pauschbetrag, oder dafür gilt schon ein Antrag auf den persönlichen Steuersatz.",
  lohnersatz: "Es gibt Elterngeld, Arbeitslosengeld, Krankengeld, eine Abfindung oder andere Einkünfte mit besonderem Steuersatz.",
  ausland: "Du, dein Ehepartner oder eine der Firmen wohnen oder sitzen nicht in Deutschland, ein Umzug ist geplant, oder das Projekt hat Mitarbeiter oder Räume im Ausland.",
  keinGewinnGeplant: "Das Projekt soll oder kann auf Dauer keinen Gewinn bringen, oder es ist eher ein Hobby. Dann zählen seine Verluste nicht.",
  besondererVerlust: "Der Verlust unterliegt einer Sonderregel, z. B. Termingeschäfte, gewerbliche Tierzucht oder ein Steuersparmodell (§ 15 Abs. 4 und § 15b EStG).",
  mitgruender: "An dem Projekt oder der neuen Firma sollen auch andere beteiligt sein, oder die Holding gehört nicht allein dir.",
  grosseFinanzierung: "Eine der Firmen zahlt Zinsen, Mieten, Leasing und Lizenzen, die für die Gewerbesteuer zusammen über 200.000 € im Jahr zählen, oder hat eigene Immobilien oder Beteiligungen mit Erträgen. Anteile der Holding an diesen Firmen zählen nicht.",
  andererGewinn: "Ein Geschäftsjahr ist nicht das Kalenderjahr, es gibt einen Gewinnabführungsvertrag, oder Gewinne für Körperschaftsteuer und Gewerbesteuer weichen sonst voneinander ab.",
  vorhandenesVermoegen: "In das Projekt kommt etwas Wertvolles, das es schon gibt, z. B. ein laufender Betrieb, Software, Marken, Maschinen oder Räume von dir.",
} as const;
export type ProjektAusschluss = keyof typeof PROJEKT_AUSSCHLUESSE;

/** Nur mit dem Abschnitt „vorhandeneGmbh“ */
export const VORHANDENE_AUSSCHLUESSE = {
  gesellschafterwechsel: "Seit dem Jahr, in dem der älteste Verlust entstand, sind innerhalb von fünf Jahren mehr als 50 % der Anteile oder Stimmen auf neue Gesellschafter übergegangen, auch über eine Kapitalerhöhung oder eine Firma darüber, oder das ist geplant.",
  fortfuehrungsverlust: "Für den alten Verlust wurde ein Antrag nach § 8d KStG gestellt. Ein zusätzlicher Geschäftsbetrieb lässt ihn dann untergehen.",
  nichtNachAnteilen: "Die Gesellschafter bekommen den Gewinn nicht genau nach ihren Anteilen, oder die GmbH hält eigene Anteile.",
  zahlungsprobleme: "Die GmbH kann vielleicht nicht alles bezahlen, ist vielleicht überschuldet, oder ihr Vermögen deckt das Stammkapital nicht und sie soll trotzdem ausschütten.",
} as const;
export type VorhandeneAusschluss = keyof typeof VORHANDENE_AUSSCHLUESSE;

export const PROJEKT_NICHT_UNTERSTUETZT: readonly string[] = [
  "Welcher Weg der richtige ist. Das Programm zeigt, was mit deinen Annahmen übrig bleibt, und empfiehlt nichts",
  "Kranken-, Pflege- und Rentenversicherung auf den Verdienst aus dem Projekt. Wo Beiträge dazukommen können, steht es als offener Punkt beim Ergebnis",
  "Ein Gehalt als Geschäftsführer, auf das Sozialversicherung anfällt",
  "Ob ein Gehalt oder eine Rechnung an die eigene Firma angemessen ist. Das entscheidet das Finanzamt im Einzelfall",
  "Ob ein freier Beruf oder ein Gewerbe vorliegt und ob das Finanzamt Anlaufverluste anerkennt",
  "Verlustrücktrag in frühere Jahre. Gerechnet ist, dass du darauf verzichtest und der Verlust in spätere Jahre geht",
  "Altersentlastungsbetrag, der durch den Verdienst aus dem Projekt dazukommt",
  "Umsatzsteuer. Alle Beträge sind ohne Umsatzsteuer",
  "Zinsen oder Gewinne auf Geld, das in der Firma bleibt",
  "Steuerermäßigungen, z. B. für Handwerker, Hilfe im Haushalt oder Parteispenden, und der Härteausgleich bei kleinen Nebeneinkünften neben Lohn",
  "Begünstigter Steuersatz für Gewinne, die in einem Einzelunternehmen bleiben (§ 34a EStG)",
  "Verkauf des Projekts ab 55 Jahren oder bei dauernder Berufsunfähigkeit (§ 16 Abs. 4 und § 34 Abs. 3 EStG)",
  "Wert eines Verlusts aus dem Verkauf oder dem Ende der eigenen Firma",
  "Der spätere Wechsel vom Einzelunternehmen in eine GmbH und das Einbringen von Anteilen in eine Holding",
  "GbR, KG und andere Personengesellschaften",
];

export const PROJEKTARTEN = ["gewerbe", "freier-beruf"] as const;
export const VERSICHERUNGEN = ["pflichtversichert", "freiwillig", "familienversichert", "privat"] as const;
export const GMBH_INHABER = ["ich", "meine-holding"] as const;

export interface Firmenangaben {
  rechtsform: (typeof HOLDING_RECHTSFORMEN)[number];
  stammkapital: Cent;
  hebesatz: number;
}

/** Eine Firma, die es für das Projekt neu gibt */
export interface NeueFirma extends Firmenangaben {
  gruendungskosten: Cent;
  /** je Jahr, nur was wegen der Firma dazukommt */
  laufendeKosten: Cent;
}

export interface Holdingannahmen extends Firmenangaben {
  gibtEsSchon: boolean;
  gruendungskosten: Cent;
  /** je Jahr. Gibt es die Holding schon, nur was durch das Projekt dazukommt */
  mehrkosten: Cent;
}

export interface VorhandeneGmbh extends Firmenangaben {
  anteil: Prozent;
  inhaber: (typeof GMBH_INHABER)[number];
  /** je Jahr, vor Steuern, negativ bei Verlust */
  gewinneOhneProjekt: Cent[];
  verlustvortragKoerperschaftsteuer: Cent;
  verlustvortragGewerbesteuer: Cent;
  /** Verlustvortrag in der Handelsbilanz nach Abzug von Rücklagen, die ihn ausgleichen können */
  verlustInBilanz: Cent;
  /** je Jahr, durch das Projekt */
  mehrkosten: Cent;
}

export interface Projektvergleichsdatei {
  name: string;
  startjahr: number;
  projekt: {
    art: (typeof PROJEKTARTEN)[number];
    /** Hebesatz am Ort, an dem du selbstständig wärst. Bei einem freien Beruf null */
    hebesatz: number | null;
    /** je Jahr: Einnahmen minus Kosten des Projekts, vor Firmenkosten, eigenem Gehalt und Steuern */
    gewinne: Cent[];
    /** Was das Projekt am Ende des letzten Jahres beim Verkauf bringt, nach Verkaufskosten. null: kein Verkauf */
    verkaufspreis: Cent | null;
  };
  person: {
    zusammenveranlagung: boolean;
    /** Gesamtbetrag der Einkünfte ohne das Projekt, je Jahr */
    einkuenfte: Cent;
    /** Alles, was von dort bis zum zu versteuernden Einkommen abgeht, ohne Freibeträge für Kinder */
    abzuege: Cent;
    eigenerLohn: boolean;
    kinder: { freibetraege: "voll" | "halb" }[];
    freierPauschbetrag: Cent;
    /** Antrag auf das Teileinkünfteverfahren für Ausschüttungen */
    teileinkuenfte: boolean;
    krankenversicherung: (typeof VERSICHERUNGEN)[number];
  };
  einzelunternehmen: { laufendeKosten: Cent };
  /** So viel vom Jahresüberschuss schütten die Firmen jedes Jahr aus. Die Holding gibt ihren Teil nach Kosten und Steuern weiter. */
  privatAnteil: Prozent;
  /** Gehalt aus der Firma je Jahr, auf allen Wegen mit Firma gleich */
  gehaelter: Cent[];
  eigeneFirma: NeueFirma | null;
  tochter: NeueFirma | null;
  holding: Holdingannahmen | null;
  vorhandeneGmbh: VorhandeneGmbh | null;
}
