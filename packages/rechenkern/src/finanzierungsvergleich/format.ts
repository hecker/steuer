import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";
import type { Darlehensdatei } from "../darlehen/format.ts";
import type { Prozent } from "../holding/format.ts";

export const FINANZIERUNG_FORMAT = "steuern-finanzierungsvergleich/1";

/** Ohne „ende“ und „unbestimmt“: Ein Vergleich braucht eine feste Laufzeit. */
export const VERGLEICH_TILGUNG = ["endfaellig", "gleiche-tilgung", "gleiche-rate"] as const;
export const WEITERGABE = ["einlage", "darlehen"] as const;
export const NAHESTEHEND = ["ja", "nein", "unklar"] as const;
export type Nahestehend = (typeof NAHESTEHEND)[number];

/** Diese Fälle fragt die Datei ab. Trifft einer zu, bricht das Programm ab. */
export const FINANZIERUNG_AUSSCHLUESSE = {
  andereGesellschafter: "Neben dem Kind hat noch jemand Anteile an der Holding, z. B. ein Elternteil. Dann kann ein Vorteil bei mehreren ankommen",
  minderjaehrig: "Das Kind ist minderjährig",
  geldUnklar: "Es ist unklar, wem das Geld gehört, z. B. bei einem gemeinsamen Konto der Eltern, oder es kommt von jemand anderem",
  bank: "Eine Bank oder ein anderer Dritter leiht der Holding Geld, und die Eltern haben dort Geld angelegt oder geben eine Sicherheit (§ 32d Abs. 2 Nr. 1 Buchst. c EStG)",
  besondererVertrag: "Rangrücktritt, Verzicht, Zinsen nach Gewinn, stille Beteiligung oder Umwandlung in Anteile",
  ausfall: "Es ist schon jetzt zweifelhaft, ob das Geld zurückkommt",
  betriebsvermoegen: "Geld, Darlehen oder Anteile gehören zu einem Betrieb der Eltern oder des Kindes",
  steuerUebernommen: "Die Eltern zahlen die Schenkungsteuer",
  gegenleistung: "Zur Schenkung gehören eine Gegenleistung, eine Auflage, ein Nießbrauch oder ein Recht auf Rückgabe",
  immobilie: "Das Geld ist für eine bestimmte Immobilie oder deren Kredit bestimmt",
  ausland: "Jemand wohnt im Ausland, oder die Holding hat dort Sitz oder Leitung",
  alteVerluste: "Die Holding hat Verluste aus früheren Jahren, macht ohne diese Zinsen Verlust oder gehört zu einer Organschaft",
  wirtschaftsjahr: "Das Geschäftsjahr der Holding ist nicht das Kalenderjahr",
} as const;
export type Finanzierungsausschluss = keyof typeof FINANZIERUNG_AUSSCHLUESSE;

export const FINANZIERUNG_NICHT_UNTERSTUETZT: readonly string[] = [
  "Ob ein Zins üblich ist und ob das Finanzamt ein Darlehen anerkennt",
  "Ob die Eltern dem Kind oder der Holding im Sinn des Steuerrechts nahestehen. Das beantwortest du selbst, bei „unklar“ zeigt das Programm beides",
  "Um wie viel die Anteile durch Geld oder ein zinsloses Darlehen wirklich mehr wert werden. Gerechnet ist die Obergrenze",
  "Steuer, wenn das Kind später Geld aus der Holding holt, auch um Zinsen oder Raten an die Eltern zu zahlen",
  "Erbschaftsteuer im Todesfall. Das Programm nennt nur, welche Forderung dann offen wäre",
  "Kirchensteuer auf Zinsen. Zahlt jemand Kirchensteuer, fehlen die Darlehen, bei denen Zinsen zu versteuern sind. Die anderen Wege rechnet das Programm",
  "Verlustrücktrag der Holding in Jahre vor der Auszahlung und der Verzicht auf den Rücktrag (§ 10d Abs. 1 EStG). Innerhalb der Laufzeit ist der Rücktrag gerechnet",
  "Günstigerprüfung und Teileinkünfteverfahren auf Antrag. Beides kann weniger Steuer bedeuten",
  "Persönlicher Steuersatz, der sich durch die Zinsen oder über die Jahre ändert",
  "Änderungen während der Laufzeit, z. B. andere Zinsen, Stundung, vorzeitige Rückzahlung oder Ausfall",
  "Was die Holding mit dem Geld verdient. Es ist auf allen Wegen gleich und fehlt deshalb",
  "Kosten, z. B. für Notar, Beratung, Buchhaltung und Sicherheiten",
  "Bürgschaft oder Pfand der Eltern statt Geld",
  "Großeltern, Geschwister, Partner oder Freunde als Geldgeber",
];

export interface Elternteil {
  name: string;
  betrag: Cent;
  /** Steuer auf den letzten verdienten Euro mit Soli, als Annahme */
  steuersatz: Prozent;
  freierPauschbetrag: Cent;
  nahestehend: Nahestehend;
  /** Frühere Schenkungen an dasselbe Kind, so wie sie in der Datei stehen. Geprüft und gerechnet wird wie in der Schenkungsdatei */
  fruehere: unknown;
}

export interface Finanzierungsdatei {
  name: string;
  auszahlung: Tag;
  /** Jemand von ihnen zahlt Kirchensteuer. Wege mit Steuer auf Zinsen fehlen dann */
  kirchensteuer: boolean;
  eltern: Elternteil[];
  kind: { name: string; steuersatz: Prozent };
  holding: { name: string; hebesatz: number; gewinn: Cent; gewerbeertrag: Cent; andereFinanzierungskosten: Cent };
  darlehen: { laufzeit: number; zinssatz: Prozent; tilgung: (typeof VERGLEICH_TILGUNG)[number]; vergleichszins: Darlehensdatei["vergleichszins"] };
  /** Wie das Kind das geliehene Geld an die Holding weitergibt. `zinssatz` nur beim Darlehen */
  weitergabe: { art: "einlage" } | { art: "darlehen"; zinssatz: Prozent };
}
