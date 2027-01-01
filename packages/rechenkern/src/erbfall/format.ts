/** Die Erbfalldatei: was ein Erbe nach einem Todesfall bei Gericht und Finanzamt bis wann tun muss. */
import type { Tag } from "../gemeinsam/datum.ts";

export const ERBFALL_FORMAT = "steuern-erbfall/1";

export const BERUFUNGEN = ["gesetz", "testament", "unklar"] as const;
export const WOHNSITZE = ["inland", "nur-ausland"] as const;
export const AUFENTHALTE = ["inland", "ausland", "kurz-ausland"] as const;
export const ENTSCHEIDUNGEN = ["offen", "angenommen", "ausgeschlagen"] as const;
export const EHEPARTNER = ["keiner", "erbe", "andere-person"] as const;
export const IMMOBILIEN = ["keine", "nicht-vermietet", "vermietet"] as const;
export const BETRIEBE = ["keiner", "gewerbe", "freiberuflich"] as const;
export const GMBH_ANTEILE = ["keine", "ja", "eingebracht"] as const;
export const UNVERSTEUERT = ["nein", "falsch-erklaert", "nie-erklaert", "unklar"] as const;
export const PFLICHTEN = ["ja", "nein", "unklar"] as const;

/** Jede Frage muss mit true oder false beantwortet sein. Ein true bricht ab und nennt den Grund. */
export const ERBFALL_AUSSCHLUESSE = {
  auslaendischesErbrecht: ["Die verstorbene Person hat zuletzt überwiegend im Ausland gelebt und nicht deutsches Recht gewählt, oder sie hat im Testament das Recht eines anderen Landes gewählt.", "Dann gilt meist das Erbrecht dieses Landes, auch für das Ausschlagen und seine Frist (Artikel 21 bis 23 EU-Erbrechtsverordnung). Diese Frist kann kürzer sein. Frag sofort ein Notariat oder einen Anwalt, der sich dort auskennt."],
  minderjaehrigOderBetreut: ["Der Erbe ist minderjährig, oder jemand anderes entscheidet für ihn, z. B. in einer Betreuung.", "Dann zählt, was die Vertretung weiß, und oft muss ein Gericht dem Ausschlagen zustimmen (§§ 1643 und 1851 BGB). Frag sofort beim Nachlassgericht oder Familiengericht nach."],
  keinErbe: ["Du bist nicht Erbe, sondern bekommst nur ein Vermächtnis oder einen Pflichtteil.", "Dafür gelten andere Regeln und Fristen. Frag ein Notariat oder einen Anwalt. Für die Steuer auf das Geld gibt es „pnpm steuern schenkung“."],
  beschraenkterErbe: ["Es gibt eine Vor- oder Nacherbschaft oder eine Testamentsvollstreckung, oder das Gericht hat eine Nachlasspflegschaft, Nachlassverwaltung oder ein Nachlassinsolvenzverfahren angeordnet.", "Dann muss zum Teil jemand anderes handeln, und Fristen können anders laufen. Frag die Person, die eingesetzt ist, oder ein Notariat."],
  erbeUnklar: ["Es ist unklar oder strittig, wer erbt, z. B. bei mehreren Testamenten, oder du erbst aus mehreren Gründen zugleich.", "Das klären Nachlassgericht, Notariat oder Anwalt. Dieses Programm legt kein Testament und keinen Erbvertrag aus."],
  erbeVerstorben: ["Du bist Erbe einer Person, die selbst geerbt hat und gestorben ist, bevor sie sich entschieden hat.", "Dann hängen zwei Fristen zusammen (§ 1952 BGB). Frag sofort ein Notariat oder einen Anwalt."],
  landwirtschaft: ["Zum Nachlass gehört ein Betrieb der Land- oder Forstwirtschaft.", "Für Höfe gibt es in einigen Ländern ein eigenes Erbrecht, und auch die Steuerfristen sind anders. Frag ein Notariat und eine Steuerberatung."],
  personengesellschaft: ["Zum Nachlass gehört ein Anteil an einer Personengesellschaft, z. B. GbR, OHG oder KG.", "Was damit passiert, steht im Gesellschaftsvertrag. Dort können kurze Fristen stehen. Frag die anderen Gesellschafter und ein Notariat oder einen Anwalt."],
} as const satisfies Record<string, readonly [frage: string, grund: string]>;
export type ErbfallAusschluss = keyof typeof ERBFALL_AUSSCHLUESSE;

/** Steht immer am Ende eines Abbruchs: Wer hier nicht weiterkommt, darf keine Frist verlieren. */
export const ERBFALL_TROTZDEM = "Die Fristen laufen trotzdem. Zum Ausschlagen sind es oft nur sechs Wochen. Frag deshalb bald nach und warte nicht auf dieses Programm.";

export interface OffeneErklaerung {
  jahr: number;
  stand: "offen" | "abgegeben";
  /** nur bei „offen“ */
  pflicht: (typeof PFLICHTEN)[number] | null;
}

export interface Nachlass {
  immobilie: (typeof IMMOBILIEN)[number];
  betrieb: (typeof BETRIEBE)[number];
  /** nur mit Betrieb: kaufmännisches Geschäft, z. B. im Handelsregister eingetragen */
  handelsgeschaeft: boolean;
  /** nur mit Betrieb */
  kleinunternehmer: boolean;
  depot: boolean;
  gmbhAnteile: (typeof GMBH_ANTEILE)[number];
  auslandsvermoegen: boolean;
  /** Die Schulden könnten höher sein als das Vermögen. */
  schuldenHoeher: boolean;
  unversteuert: (typeof UNVERSTEUERT)[number];
}

export interface Erbfalldatei {
  verstorben: string;
  erbe: string;
  todestag: Tag;
  /** Tag, seit dem der Erbe vom Tod und davon weiß, dass und warum er erbt */
  kenntnis: Tag;
  berufung: (typeof BERUFUNGEN)[number];
  /** nur bei „testament“, null: Das Nachlassgericht hat es noch nicht bekannt gegeben. */
  bekanntgabe: Tag | null;
  /** Ein Testament liegt noch zu Hause und nicht beim Gericht. */
  testamentZuHause: boolean;
  letzterWohnsitz: (typeof WOHNSITZE)[number];
  erbeBeiFristbeginn: (typeof AUFENTHALTE)[number];
  entscheidung: (typeof ENTSCHEIDUNGEN)[number];
  /** Tag, an dem die Erklärung beim Gericht war */
  ausgeschlagenAm: Tag | null;
  ehepartner: (typeof EHEPARTNER)[number];
  miterben: boolean;
  /** nur mit Miterben, null: noch nicht geteilt */
  geteiltAm: Tag | null;
  /** null nach dem Ausschlagen */
  nachlass: Nachlass | null;
  erklaerungen: OffeneErklaerung[];
  /** Kennungen erledigter Schritte */
  erledigt: string[];
}

export const ERBFALL_NICHT_UNTERSTUETZT: readonly string[] = [
  "Testament, Erbvertrag, Erbschein, Pflichtteil und Streit unter Erben. Das gehört zu einem Notariat oder Anwalt",
  "Ob du das Erbe annehmen oder ausschlagen sollst",
  "Alles außerhalb von Gericht und Finanzamt: Standesamt, Rente, Krankenkasse, Versicherungen, Miete und Verträge. Lebens- und Unfallversicherungen wollen oft sehr schnell Bescheid wissen",
  "Die Steuer und der Wert des Erbes bei Immobilie, Betrieb oder GmbH-Anteilen. Die Anzeige beim Finanzamt ist trotzdem nötig",
  "Die gemeinsame Erklärung der Erbengemeinschaft und die Aufteilung der Einkünfte. Genannt wird nur die Frist",
  "Fristen, die das Finanzamt in einem Brief setzt, eine frühere Anforderung und Fristverlängerungen",
  "Laufende Steuern eines geerbten Betriebs, z. B. Voranmeldungen, Lohnsteuer, Gewerbesteuer und Vorauszahlungen. Diese Termine laufen weiter",
  "Wer erst später erfährt, dass sein Erbe beschränkt oder belastet ist, und andere Gründe, aus denen eine Frist später beginnt oder ruht. Das Programm nennt dann einen zu frühen Tag",
  "Wenn die verstorbene Person in Deutschland nicht unbeschränkt steuerpflichtig war",
  "Erbfälle vor 2025",
];
