/** Die Auskunftsdatei: ein Antrag auf verbindliche Auskunft vor einem geplanten Schritt (§ 89 Abs. 2 AO, StAuskV). */
import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";

export const AUSKUNFT_FORMAT = "steuern-auskunft/1";

export const AUSKUNFT_STEUERN = {
  einkommensteuer: "Einkommensteuer",
  koerperschaftsteuer: "Körperschaftsteuer",
  gewerbesteuer: "Gewerbesteuer",
  umsatzsteuer: "Umsatzsteuer",
  schenkungsteuer: "Erbschaft- und Schenkungsteuer",
  grunderwerbsteuer: "Grunderwerbsteuer",
} as const;
export type Auskunftsteuer = keyof typeof AUSKUNFT_STEUERN;

export const ROLLEN = ["einbringend", "uebernehmend"] as const;

/** Jede Frage muss mit true oder false beantwortet sein. Ein true bricht ab und nennt den Grund. */
export const AUSKUNFT_AUSSCHLUESSE = {
  verwirklicht: ["Der Schritt ist im Wesentlichen schon passiert oder lässt sich nicht mehr anders machen.", "Dann ist eine verbindliche Auskunft ausgeschlossen. Die Frage klärt sich erst mit der Steuererklärung und dem Bescheid (AEAO zu § 89 AO, Nr. 3.5.2)."],
  vorEntscheidung: ["Der Schritt muss passieren, bevor das Finanzamt entschieden hat.", "Auch dann gibt es keine Auskunft mehr (AEAO zu § 89 AO, Nr. 3.5.2). Die Gebühr kann trotzdem anfallen."],
  varianten: ["Es ist noch nicht ernsthaft geplant, oder das Finanzamt soll mehrere Varianten vergleichen.", "Eine Auskunft gibt es nur für einen bestimmten, ernsthaft geplanten Schritt (AEAO zu § 89 AO, Nr. 3.4.2 und 3.5.1). Entscheide dich zuerst für einen Weg."],
  steuervorteil: ["Es geht vor allem darum, einen Steuervorteil zu erzielen, z. B. mit einem Steuersparmodell.", "Dann soll das Finanzamt keine Auskunft geben (AEAO zu § 89 AO, Nr. 3.5.4)."],
  fremdeSteuer: ["Es geht um die Steuer einer anderen Person oder Firma, die es schon gibt.", "Den Antrag kann nur stellen, um wessen Steuer es geht (AEAO zu § 89 AO, Nr. 3.2.2 und 3.4.3)."],
  bereitsBeantragt: ["Für denselben Fall ist schon bei einem anderen Finanzamt oder beim Bundeszentralamt für Steuern eine Auskunft beantragt.", "Im Antrag musst du erklären, dass das nicht so ist (§ 1 Abs. 1 Nr. 6 StAuskV)."],
  nochNichtGegruendet: ["Der Schritt soll durch eine Firma passieren, die es noch nicht gibt.", "Dafür gelten eigene Regeln, wer den Antrag stellen darf (§ 1 Abs. 4 StAuskV). Das wird nicht unterstützt."],
  gemeinsameEinkuenfte: ["Der Fall betrifft mehrere Personen gemeinsam, z. B. eine GbR, eine andere Personengesellschaft oder eine Erbengemeinschaft.", "Dann müssen alle den Antrag gemeinsam stellen (§ 1 Abs. 2 Nr. 1 StAuskV). Das wird nicht unterstützt."],
  organschaft: ["Es geht um eine Organschaft, also Firmen, die für die Steuer zusammengefasst werden.", "Dann müssen alle den Antrag gemeinsam stellen (§ 1 Abs. 2 Nr. 2 bis 4 StAuskV). Das wird nicht unterstützt."],
  umwandlung: ["Es geht um eine Verschmelzung, Spaltung, einen Formwechsel oder eine Einbringung in eine Personengesellschaft.", "Dafür gelten teils eigene Regeln zum Antrag (§ 1 Abs. 2 Nr. 5 StAuskV). Unterstützt ist nur die Einbringung in eine GmbH, UG oder AG."],
  ausland: ["Für den Antragsteller ist bei einer der Steuern noch kein deutsches Finanzamt zuständig, z. B. weil er im Ausland lebt.", "Dann ist oft das Bundeszentralamt für Steuern zuständig (§ 89 Abs. 2 Satz 3 AO). Das wird nicht unterstützt."],
  verrechnungspreise: ["Es geht um Preise zwischen verbundenen Firmen in verschiedenen Ländern oder um den Gewinn einer Betriebsstätte im Ausland.", "Dafür gibt es ein eigenes Verfahren (§ 89a AO). Eine verbindliche Auskunft soll es dann nicht geben (AEAO zu § 89 AO, Nr. 3.5.4)."],
  lohnsteuer: ["Es geht um die Lohnsteuer, auch als Arbeitgeber.", "Dafür gibt es die Anrufungsauskunft beim Betriebsstättenfinanzamt (§ 42e EStG). Sie kostet keine Gebühr (AEAO zu § 89 AO, Nr. 4.1.3)."],
} as const satisfies Record<string, readonly [frage: string, grund: string]>;
export type AuskunftAusschluss = keyof typeof AUSKUNFT_AUSSCHLUESSE;

/** Texte, die nur der Mensch schreiben kann. Eine leere Liste heißt: fehlt noch. */
export const AUSKUNFT_TEXTE = {
  sachverhalt: "Was du genau vorhast, vollständig und ohne Lücken (§ 1 Abs. 1 Nr. 2 StAuskV)",
  interesse: "Warum die Antwort für deine Steuer wichtig ist (§ 1 Abs. 1 Nr. 3 StAuskV)",
  rechtsproblem: "Was rechtlich unklar ist (§ 1 Abs. 1 Nr. 4 StAuskV)",
  rechtsstandpunkt: "Deine eigene Ansicht, ausführlich begründet (§ 1 Abs. 1 Nr. 4 StAuskV)",
  rechtsfragen: "Konkrete Rechtsfragen an das Finanzamt (§ 1 Abs. 1 Nr. 5 StAuskV)",
} as const;
export type Auskunfttext = keyof typeof AUSKUNFT_TEXTE;

export interface Antragsteller {
  name: string;
  art: "person" | "gesellschaft";
  /** nur bei einer Einbringung */
  rolle: (typeof ROLLEN)[number] | null;
}

export interface Auswirkung {
  steuer: Auskunftsteuer;
  /** nur, wenn die Auskunft für mehrere Jahre gelten soll */
  jahr: number | null;
  /** Steuer, wenn die eigene Ansicht stimmt */
  eigeneAnsicht: Cent;
  /** Steuer, wenn das Finanzamt das Gegenteil annimmt */
  gegenansicht: Cent;
}

export interface Auskunftsdatei {
  antragsteller: Antragsteller[];
  /** Einbringung in eine GmbH, UG oder AG: Alle Beteiligten stellen den Antrag gemeinsam. */
  einbringung: boolean;
  empfangsbevollmaechtigt: string | null;
  vorhaben: string;
  /** Tag, an dem der Antrag beim Finanzamt ankommt oder ankommen soll */
  eingang: Tag;
  /** Ab diesem Tag soll der Schritt frühestens passieren */
  umsetzungAb: Tag;
  steuerarten: Auskunftsteuer[];
  gewerbesteuer: "betroffen" | "ausgenommen" | "nicht-betroffen";
  /** Jahre, für die die Auskunft gelten soll, wenn sich der Fall jedes Jahr auswirkt */
  zeitraum: { von: number; bis: number } | null;
  texte: Record<Auskunfttext, string[]>;
  gegenstandswert: { art: "steuerunterschied"; auswirkungen: Auswirkung[] } | { art: "nicht-bestimmbar" };
  /** Woher die Beträge kommen oder warum es keine gibt */
  erlaeuterung: string[];
}

/** Erkennt das Programm nicht immer selbst */
export const AUSKUNFT_NICHT_UNTERSTUETZT: readonly string[] = [
  "Ob das Finanzamt eine Auskunft gibt und wie sie ausfällt. Einen Anspruch auf eine bestimmte Antwort gibt es nicht",
  "Ob deine Rechtsansicht stimmt, ob Sachverhalt und Fragen genau genug sind und ob sich der Antrag lohnt",
  "Die Steuerbeträge für den Gegenstandswert. Du rechnest sie vorher aus oder lässt sie rechnen",
  "Welches Finanzamt zuständig ist. Eine Auskunft vom falschen Amt bindet nicht",
  "Anträge, die vor 2026 eingegangen sind",
  "Zusage nach einer Betriebsprüfung (§ 204 AO), Auskünfte des Zolls und der Gemeinde",
  "Einspruch gegen die Auskunft, die Ablehnung oder die Gebühr",
];

/** Diesen Satz zeigen andere Befehle, wenn vor einem Schritt noch etwas zu klären ist. */
export const AUSKUNFT_VORHER = "Vor dem Schritt kannst du beim Finanzamt eine verbindliche Auskunft beantragen (§ 89 Abs. 2 AO), danach nicht mehr. Sie kostet meist eine Gebühr. Voraussetzungen, Gebühr und Vorlage: „pnpm steuern auskunft“.";
