/**
 * Holt alle Meldungen aus dem Ergebnis einer Rechnung, auch aus tieferen Teilen wie einzelnen Wohnungen.
 * So gilt für jede Dateiart dasselbe: Der Name des Feldes sagt, ob ein Text die Abgabe aufhält oder nur sichtbar sein muss.
 */
import { istObjekt } from "../buchungen/lesen.ts";

/** Muss vor der Abgabe geklärt sein. Was niemand klären kann, z. B. eine offene Rechtsfrage, gehört nicht in ein solches Feld. */
export const OFFENE_FELDER: readonly string[] = ["offen", "fehlt", "fehltNoch", "klaeren", "warnungen"];
/** Muss der Mensch sehen, hält die Abgabe aber nicht auf */
export const HINWEISFELDER: readonly string[] = ["hinweise", "warnung", "offeneRechtsfragen", "versaeumnis.folgen", "versaeumnis.nochMoeglich"];

export interface Meldungen { offen: string[]; hinweise: string[] }

const texte = (wert: unknown): string[] => (typeof wert === "string" ? [wert] : Array.isArray(wert) ? wert.filter((x) => typeof x === "string") : []);

export function sammleMeldungen(ergebnisse: readonly unknown[]): Meldungen {
  const offen = new Set<string>();
  const hinweise = new Set<string>();
  const suche = (wert: unknown, name: string, vor: string): void => {
    if (Array.isArray(wert)) {
      // Bei mehreren Wohnungen gehört der Name dazu, sonst ist unklar, welche gemeint ist.
      for (const x of wert) suche(x, name, istObjekt(x) && typeof x["objekt"] === "string" ? `„${x["objekt"]}“: ` : vor);
    } else if (istObjekt(wert)) {
      for (const [feld, inhalt] of Object.entries(wert)) {
        const ist = (liste: readonly string[]): boolean => liste.includes(feld) || liste.includes(`${name}.${feld}`);
        if (ist(OFFENE_FELDER)) for (const t of texte(inhalt)) offen.add(vor + t);
        else if (ist(HINWEISFELDER)) for (const t of texte(inhalt)) hinweise.add((feld === "offeneRechtsfragen" ? "Nicht amtlich geklärt: " : "") + vor + t);
        suche(inhalt, feld, vor);
      }
    }
  };
  for (const e of ergebnisse) suche(e, "", "");
  return { offen: [...offen], hinweise: [...hinweise].filter((h) => !offen.has(h)) };
}
