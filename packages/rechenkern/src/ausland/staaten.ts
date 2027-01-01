import { type Staatenregel, type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";

export type Steuerfolge =
  /** In Deutschland steuerpflichtig, die ausländische Steuer wird angerechnet oder abgezogen */
  | "steuerpflichtig"
  /** Steuerfrei, erhöht aber den Steuersatz (§ 32b Abs. 1 Satz 1 Nr. 3 EStG) */
  | "progression"
  /** Steuerfrei ohne Folgen für den Steuersatz (§ 32b Abs. 1 Satz 2 EStG). Gehört in kein Formular. */
  | "ohneWirkung";

export const staatenAus = (w: Wissen): [string, Staatenregel][] => Object.entries(w.datei.staaten ?? {}).filter(([, s]) => s.status === "belegt");
export const staatenListe = (jahr: number): string => staatenAus(ladeWissen("ausland", jahr)).map(([name]) => name).join(", ");

export const regelFuer = (staat: string, jahr: number): Staatenregel | null => staatenAus(ladeWissen("ausland", jahr)).find(([name]) => name === staat)?.[1] ?? null;

/** Für Vermietung. Andere freigestellte Einkünfte gibt es hier nicht. */
export function steuerfolge(regel: Staatenregel): Steuerfolge {
  if (regel.methode !== "freistellung") return "steuerpflichtig";
  return regel.eu ? "ohneWirkung" : "progression";
}

export const unbekannterStaat = (staat: string, jahr: number): string =>
  `„${staat}“: Was das Abkommen mit diesem Staat regelt, ist hier nicht geprüft. Das wird nicht unterstützt. Möglich sind: ${staatenListe(jahr)}. Bitte an eine Steuerberatung wenden.`;
