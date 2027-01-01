/** Macht aus `umfang` einen Fragebogen. Es gibt keine zweite Liste. */
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { OHNE_BEFEHL, type Umfang, umfang } from "../umfang.ts";
import { EIGNUNG_FORMAT } from "./format.ts";

export interface Eignungsfrage {
  nr: number;
  text: string;
  /** "abbruch": Das Programm bricht ab. "falsch": Es erkennt den Fall nicht immer, das Ergebnis stimmt dann nicht. */
  folge: "abbruch" | "falsch";
}

export interface Themenfragen {
  thema: string;
  titel: string;
  fuerWen: string;
  jahre: readonly number[];
  stand: string;
  fragen: Eignungsfrage[];
}

export interface Fragebogen {
  art: "eignungsfragen";
  /** Alle Themen zur Auswahl, oder die gewählten mit ihren Fragen */
  auswahl: boolean;
  themen: Themenfragen[];
  ohneBefehl: { stand: string; fragen: Eignungsfrage[] };
  /** Zum Ausfüllen. null heißt: noch nicht gefragt. So lässt sich die Datei nicht auswerten. */
  vorlage: object | null;
}

/** Kennung einer Liste (FNV-1a). Ändert sich ein Fall oder kommt einer dazu, passen alte Antworten nicht mehr. */
export function standVon(texte: readonly string[]): string {
  let h = 0x811c9dc5;
  for (const zeichen of texte.join("\n")) h = Math.imul(h ^ (zeichen.codePointAt(0) ?? 0), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, "0");
}

/** Dieser Befehl selbst ist kein Thema. */
export const themen = (): readonly Umfang[] => umfang().filter((u) => u.id !== "eignung");

export function fragenZu(u: Umfang): Eignungsfrage[] {
  const texte = [...u.ausschluesse.map((text) => ({ text, folge: "abbruch" as const })), ...u.nichtUnterstuetzt.map((text) => ({ text, folge: "falsch" as const }))];
  return texte.map((t, i) => ({ nr: i + 1, ...t }));
}

export const standZu = (u: Umfang): string => standVon(fragenZu(u).map((f) => f.text));
export const OHNE_BEFEHL_STAND = standVon(OHNE_BEFEHL);

export function erstelleFragebogen(gewaehlt: readonly string[]): Fragebogen {
  const alle = themen();
  const unbekannt = gewaehlt.filter((id) => !alle.some((u) => u.id === id));
  if (unbekannt.length > 0) throw new SteuernFehler(`Das Thema „${unbekannt.join("“, „")}“ gibt es nicht. Möglich: ${alle.map((u) => u.id).join(", ")}.`);
  const auswahl = gewaehlt.length === 0;
  const teil = auswahl ? alle : alle.filter((u) => gewaehlt.includes(u.id));
  const offen = { trifftZu: null, unsicher: null };
  return {
    art: "eignungsfragen",
    auswahl,
    themen: teil.map((u) => ({ thema: u.id, titel: u.titel, fuerWen: u.fuerWen, jahre: u.jahre, stand: standZu(u), fragen: auswahl ? [] : fragenZu(u) })),
    ohneBefehl: { stand: OHNE_BEFEHL_STAND, fragen: OHNE_BEFEHL.map((text, i) => ({ nr: i + 1, text, folge: "abbruch" })) },
    vorlage: auswahl ? null : {
      format: EIGNUNG_FORMAT,
      ohneBefehl: { stand: OHNE_BEFEHL_STAND, ...offen },
      anderes: null,
      frist: { finanzamtNenntTag: null, landUndForst: null, taetigkeitBeendet: null },
      themen: teil.map((u) => ({ thema: u.id, jahr: null, stand: standZu(u), ...offen, fragen: [], belege: [] })),
    },
  };
}
