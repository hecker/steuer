/** Die Vermietungsdatei für mehrere Objekte oder für ein Objekt, das einem Ehepaar gemeinsam gehört. Ein Objekt hat dieselben Felder wie in `format.ts`. */
import type { Cent } from "../gemeinsam/geld.ts";
import type { MietKostenArt, Vermietung, Zuordnung } from "./format.ts";

export const VERMIETUNGEN_FORMAT = "steuern-vermietungen/1";

/** Nur bei zwei Personen. Jede Frage braucht ein Ja oder Nein, ein true bricht ab. */
export const PAAR_AUSSCHLUESSE = {
  getrennteErklaerung: "Ihr seid nicht verheiratet oder verpartnert, oder ihr gebt keine gemeinsame Einkommensteuererklärung ab. Gehört euch etwas gemeinsam, braucht es dann eine eigene Erklärung für die Gemeinschaft (§ 180 Abs. 1 Satz 1 Nr. 2 Buchst. a AO).",
  weitereEigentuemer: "Ein Objekt gehört auch anderen Personen oder einer Gesellschaft, auch einer GbR nur aus euch beiden. Bei einer gemieteten Wohnung: Außer euch beiden steht noch jemand im Mietvertrag oder vermietet mit.",
  feststellung: "Das Finanzamt stellt die Einkünfte aus einem gemeinsamen Objekt gesondert fest oder hat dafür eine eigene Erklärung verlangt.",
  andersGeteilt: "Ihr habt vereinbart, Miete oder Kosten eines gemeinsamen Objekts anders zu teilen als nach euren Anteilen (R 21.6 EStR).",
  ungleichBezahlt: "Bei einem gemeinsamen Objekt hat nicht jeder Kauf oder Bau nach seinem Anteil bezahlt. Die Abschreibung bekommt nur, wer die Kosten getragen hat (R 21.6 EStR).",
  anteilUebertragen: "Ein Objekt oder ein Anteil daran wurde zwischen euch verschenkt oder verkauft.",
  fremdesDarlehen: "Für ein Objekt fallen Zinsen aus einem Darlehen an, das einer seiner Eigentümer nicht selbst mit aufgenommen hat. Solche Zinsen sind oft nicht abziehbar (H 21.2 EStH).",
} as const;

/** Je Darlehen für mehrere Zwecke. Ein true bricht ab. */
export const DARLEHEN_AUSSCHLUESSE = {
  vermischt: "Das geliehene Geld lief über ein Konto mit anderem Geld, und es lässt sich nicht nachweisen, was damit bezahlt wurde.",
  nochNichtAusgezahlt: "Das Darlehen war bei der ersten Zinszahlung dieses Jahres noch nicht ganz ausgezahlt oder noch nicht ganz verwendet.",
  ungleichGetilgt: "Ein Teil des Darlehens wurde gezielt für einen der Zwecke getilgt, oder es wurde später aufgestockt.",
  zweckGeaendert: "Etwas, das mit dem Darlehen bezahlt wurde, ist inzwischen verkauft, verschenkt oder anders genutzt.",
  fremdwaehrung: "Das Darlehen lautet auf eine fremde Währung oder hat ein solches Darlehen abgelöst.",
} as const;

/** Zum Vergleich: Zeilen der letzten Anlage V, zusammengefasst */
export const VORJAHR_FELDER = {
  miete: "Miete ohne Nebenkosten",
  nebenkosten: "Laufende Nebenkosten vom Mieter",
  abrechnung: "Nebenkostenabrechnung",
  nachzahlung: "Mieten für frühere Jahre, verrechnete Kaution",
  garage: "Garage oder Stellplatz",
  umsatzsteuer: "Umsatzsteuer, die Gäste bezahlt haben",
  umsatzsteuerErstattet: "Umsatzsteuer, vom Finanzamt erstattet",
  abschreibung: "Abschreibung des Gebäudes",
  moebel: "Abschreibung der Möbel und Geräte",
  erhoeht: "Erhöhte Abschreibung, Denkmal oder Sanierungsgebiet",
  schuldzinsen: "Schuldzinsen",
  geldbeschaffung: "Kosten der Finanzierung",
  erhaltungSofort: "Reparaturen, sofort abgezogen",
  erhaltungVerteilt: "Verteilte Reparaturen, alle Jahre zusammen",
  umgelegt: "Umgelegte Kosten",
  nichtUmgelegt: "Nicht umgelegte Kosten",
  umsatzsteuerGezahlt: "Umsatzsteuer, an das Finanzamt gezahlt",
  sonstige: "Sonstige Kosten",
} as const;
export type VorjahrFeld = keyof typeof VORJAHR_FELDER;
export const EINNAHME_FELDER: readonly VorjahrFeld[] = ["miete", "nebenkosten", "abrechnung", "nachzahlung", "garage", "umsatzsteuer", "umsatzsteuerErstattet"];

/** Anteil am Eigentum, `zaehler`/`nenner` */
export interface Eigentuemer {
  name: string;
  zaehler: number;
  nenner: number;
}

export interface Vermietungsobjekt {
  angaben: Vermietung;
  /** In der Reihenfolge von `personen` */
  eigentuemer: Eigentuemer[];
  /** null: erstes Jahr oder kein Vergleich gewünscht */
  vorjahr: { werte: Partial<Record<VorjahrFeld, Cent>>; ueberschuss: Cent } | null;
}

export interface Objektdarlehen {
  text: string;
  zahlungen: { text: string; art: MietKostenArt; betrag: Cent }[];
  verwendung: { objekt: string; betrag: Cent; zuordnung: Zuordnung }[];
  /** Für alles, was nicht zu den Objekten in der Datei gehört */
  andereZwecke: Cent;
}

export interface Vermietungen {
  jahr: number;
  /** Alle aus der Einkommensteuererklärung, eine oder zwei. Die erste ist „Person A“ im Formular. */
  personen: string[];
  objekte: Vermietungsobjekt[];
  darlehen: Objektdarlehen[];
  hinweise: string[];
}
