/** Die Erbfalldatei: ein Todesfall aus Sicht einer Person, die erbt oder erben könnte. Daraus entsteht die Liste mit Fristen. */
import type { Tag } from "../gemeinsam/datum.ts";

export const ERBFALL_FORMAT = "steuern-erbfall/1";

export const ANNAHMEN = ["offen", "angenommen", "ausgeschlagen"] as const;
export type Annahme = (typeof ANNAHMEN)[number];

/** Wo der Erbe an dem Tag war, an dem die Frist zur Ausschlagung beginnt (§ 1944 Abs. 3 BGB). `ausland-reise`: nur zu Besuch oder im Urlaub dort */
export const AUFENTHALTE = ["deutschland", "ausland-wohnsitz", "ausland-reise"] as const;
export type Aufenthalt = (typeof AUFENTHALTE)[number];

/** Musste die verstorbene Person Umsatzsteuer erklären? Auch ohne Betrieb möglich, z. B. bei einem vermieteten Laden. */
export const UMSATZSTEUER = ["ja", "nein", "unklar"] as const;

/** Jahr vor dem Tod: Die Erklärung dafür fehlt oft noch. `erledigt`: abgegeben oder sicher nicht nötig */
export const VORJAHR = ["erledigt", "offen", "unklar"] as const;

/** Sind die Schulden höher als das Vermögen? */
export const SCHULDEN = ["ja", "nein", "unklar"] as const;

/** Aufgaben, die als erledigt gelten können. Mit `-` am Ende folgt ein Jahr. Die Ausschlagung steht nicht dabei, dafür gibt es `annahme`. */
export const ABHAKBAR = [
  "testament-abgeben", "schulden", "anzeige-erbschaft", "umsatzsteuer", "betrieb-weiter", "betrieb-zu", "betrieb-entscheiden", "betrieb-haftung", "betrieb-gewinn", "depot", "firmenanteile", "grundbuch",
  "einkommensteuer-", "aufteilung", "gemeinsame-kapitalertraege", "gemeinsame-erklaerung", "gemeinsame-erklaerung-", "nacherklaerung",
] as const;

export const BETRIEBSARTEN = ["gewerbe", "freiberuf"] as const;

/** Jede Frage muss mit true oder false beantwortet sein. Ein true bricht ab. */
export const ERBFALL_AUSSCHLUESSE = {
  todestagUnklar: "Der Todestag steht nicht genau fest.",
  auslaendischesRecht: "Für das Erbe gilt ausländisches Recht oder das ist unklar. So ist es oft, wenn die verstorbene Person im Ausland oder in mehreren Ländern gelebt hat, im Testament das Recht eines anderen Landes gewählt hat oder Staatsangehörige der Türkei, des Iran oder eines Nachfolgestaats der Sowjetunion war. Dann können ganz andere und auch kürzere Fristen gelten. Frag sofort ein Notariat oder eine Anwaltskanzlei.",
  nichtSelbst: "Die erbende Person ist minderjährig, wird rechtlich betreut oder kann gerade nicht selbst entscheiden. Dann braucht eine Ausschlagung oft eine Genehmigung vom Gericht, und die Frist läuft anders. Frag sofort beim Nachlassgericht.",
  erbeVerstorben: "Die erbende Person ist selbst gestorben, bevor sie sich entschieden hat. Ihr Recht auszuschlagen geht auf ihre eigenen Erben über, und die Frist endet anders (§ 1952 BGB). Frag sofort beim Nachlassgericht oder in einer Anwaltskanzlei.",
  erbfolgeUnklar: "Wer erbt, ist strittig oder unklar. Das klären Nachlassgericht, Notariat oder Anwaltskanzlei.",
  keinErbe: "Es geht nicht um ein normales Erbe, sondern um Pflichtteil, Vermächtnis, Erbvertrag mit Gegenleistung oder Vor- und Nacherbschaft. Dafür ist ein Notariat oder eine Anwaltskanzlei zuständig.",
  andereVerwalten: "Ein Testamentsvollstrecker, Nachlasspfleger, Nachlassverwalter oder Insolvenzverwalter kümmert sich um den Nachlass. Frag dort, wer welche Erklärung abgibt.",
  besondererBetrieb: "Zum Nachlass gehören Land- und Forstwirtschaft oder ein Anteil an einer Personengesellschaft, z. B. GbR, OHG oder KG. Dafür gelten teils andere Fristen und Regeln.",
} as const;
export type ErbfallAusschluss = keyof typeof ERBFALL_AUSSCHLUESSE;

export interface Testamentangaben {
  /** Tag, an dem das Nachlassgericht dem Erben den Inhalt bekannt gegeben hat. null: noch nicht */
  bekanntgabe: Tag | null;
  /** Ein deutsches Gericht, ein deutscher Notar oder Konsul hat es eröffnet, und daraus geht klar hervor, wie der Erbe mit dem Verstorbenen verwandt ist (§ 30 Abs. 3 ErbStG) */
  eroeffnetUndVerhaeltnisKlar: boolean;
}

export interface Betriebsangaben {
  art: (typeof BETRIEBSARTEN)[number];
  /** Seit diesem Tag führen die Erben ihn weiter. null: nicht */
  fortgefuehrtSeit: Tag | null;
  /** Tag, an dem er geschlossen wurde. null: nicht */
  geschlossenAm: Tag | null;
}

export interface Fehljahr {
  jahr: number;
  /** Kalenderjahr, in dem die verstorbene Person die Erklärung abgegeben hat. null: nie abgegeben */
  abgegebenIn: number | null;
}

export interface Nacherklaerungsangaben {
  /** Erträge aus Ländern außerhalb von EU und EFTA, oder das ist unklar */
  ausserhalbEuEfta: boolean;
  jahre: Fehljahr[];
}

export interface Erbfalldatei {
  verstorben: string;
  erbe: string;
  todestag: Tag;
  /** Seit diesem Tag weiß der Erbe vom Tod und davon, dass und warum er erbt */
  bekanntSeit: Tag;
  annahme: Annahme;
  /** Nur bei `ausgeschlagen`: Tag, an dem die Erklärung beim Gericht ankam */
  ausschlagungEingang: Tag | null;
  ueberschuldet: (typeof SCHULDEN)[number];
  /** Letzter Wohnsitz nur im Ausland, es gilt aber deutsches Erbrecht */
  letzterWohnsitzNurAusland: boolean;
  /** null, solange das Gericht ein Testament noch nicht bekannt gegeben hat: Dann hat die Frist noch nicht begonnen */
  aufenthaltBeiFristbeginn: Aufenthalt | null;
  testament: Testamentangaben | null;
  /** Zahl der Erben, den Erben dieser Datei mitgezählt */
  erben: number;
  /** Tag der verbindlichen Vereinbarung, die den ganzen Nachlass verteilt */
  aufteilung: { am: Tag; rueckwirkend: boolean } | null;
  verheiratet: boolean;
  steuerberatung: boolean;
  umsatzsteuer: (typeof UMSATZSTEUER)[number];
  vorjahr: (typeof VORJAHR)[number];
  /** Noch frühere Jahre, für die eine Einkommensteuererklärung fehlt */
  offeneJahre: number[];
  nachlass: {
    immobilie: boolean;
    vermietung: boolean;
    depot: boolean;
    firmenanteile: boolean;
    ausland: boolean;
    betrieb: Betriebsangaben | null;
  };
  unversteuert: Nacherklaerungsangaben | null;
  /** Kennungen der Aufgaben, die schon erledigt sind */
  erledigt: string[];
}

/** Erkennt das Programm nicht immer selbst */
export const ERBFALL_NICHT_UNTERSTUETZT: readonly string[] = [
  "Wer erbt und wie viel, Testament, Pflichtteil, Erbvertrag und ob sich eine Ausschlagung lohnt. Dafür sind Notariat oder Anwalt zuständig",
  "Anfechtung einer versäumten oder falschen Ausschlagung, und eine Frist, die wegen höherer Gewalt angehalten ist (§§ 206, 1954 BGB)",
  "Ablauf einer Nachlassinsolvenz und wie du die Haftung begrenzt. Das Programm nennt nur die Pflicht, sofort zu handeln",
  "Höhe der Steuern. Die Erbschaftsteuer rechnet `schenkung`, auch mit Immobilien oder einem Anteil an einer GmbH oder UG. Betriebe gehen dort nicht",
  "Die letzte Einkommensteuererklärung selbst: Das Programm nennt nur, bis wann sie fällig ist. Ob sie Pflicht ist, entscheidet es nicht",
  "Steuervorteile beim Erben eines Betriebs oder von GmbH-Anteilen, ihre Bedingungen und Anträge (§§ 13a bis 13c, 19a, 28a ErbStG)",
  "Nachlass in mehreren Schritten verteilen, Ausgleichszahlungen zwischen Erben und der Verkauf geerbter Sachen",
  "Ob eine Steuer verjährt ist. Das Programm nennt nur, bis wann du mindestens mit einer Nachforderung rechnen solltest. Es kann länger dauern",
  "Selbstanzeige nach § 371 AO",
  "Steuern und Fristen im Ausland, und Meldungen über Beteiligungen im Ausland (§ 138 Abs. 2 AO)",
  "Feiertage, die nur in einzelnen Ländern oder Orten gelten. Das Programm weist auf sie hin",
  "Alles außer Steuern und Ausschlagung, z. B. Bestattung, Rente, Versicherungen, Verträge und Erbschein",
];
