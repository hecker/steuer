import { type Tag, jahrVon, monatVon, monatsende } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import type { Cent } from "../gemeinsam/geld.ts";
import type { Wissen } from "../gemeinsam/wissen.ts";
import { vomHundert } from "../holding/steuern.ts";
import type { Rente } from "./format.ts";

/** Ab hier gilt der Besteuerungsanteil. Renten von vorher zählen wie ein Beginn in diesem Jahr (§ 22 Nr. 1 Satz 3 Buchst. a Doppelbuchst. aa Satz 3 EStG). */
export const ERSTES_JAHR = 2005;

const monatszahl = (t: Tag): number => jahrVon(t) * 12 + monatVon(t) - 1;

/**
 * Jahr für den Prozentsatz. Nach einer früheren Rente aus derselben Versicherung wird der Beginn um deren Laufzeit vorverlegt
 * (Satz 8, BMF-Schreiben vom 19.08.2013, Rz. 224 bis 228). Die Beispiele dort rechnen in vollen Monaten.
 */
export function massgebendesJahr(r: Pick<Rente, "name" | "beginn" | "vorhergehende">): number {
  const v = r.vorhergehende;
  if (v === null || jahrVon(v.ende) < ERSTES_JAHR) return Math.max(jahrVon(r.beginn), ERSTES_JAHR);
  const angefangen = monatszahl(v.ende) - monatszahl(v.beginn) + 1;
  const teile = (v.beginn.endsWith("-01") ? 0 : 1) + (v.ende === monatsende(v.ende) ? 0 : 1);
  const [spaet, frueh] = [angefangen - teile, angefangen].map((monate) => Math.max(ERSTES_JAHR, Math.floor((monatszahl(r.beginn) - monate) / 12))) as [number, number];
  if (spaet !== frueh) throw new SteuernFehler(`${r.name}: Die frühere Rente lief nicht nur volle Monate. Je nachdem, wie die angefangenen Monate zählen, gilt ein anderer Prozentsatz. Das ist amtlich nicht geklärt und wird nicht unterstützt. Der Prozentsatz steht in deinem letzten Steuerbescheid, oder frag das Finanzamt.`);
  return frueh;
}

export interface Rentenwerte {
  name: string;
  art: Rente["art"];
  beginn: Tag;
  /** Jahr, nach dem sich der Prozentsatz richtet */
  massgebendesJahr: number;
  /** Steuerpflichtiger Teil in Prozent */
  anteil: number;
  rentenbetragCent: Cent;
  anpassungsbetragCent: Cent;
  /** Fest bis zum Ende der Rente, ab dem Jahr nach dem Beginn */
  steuerfreiCent: Cent;
  steuerpflichtigCent: Cent;
}

/** Erhöhungen sind voll steuerpflichtig, der Rest zum Prozentsatz (BMF, Rz. 230 bis 234). */
export function rechneRente(r: Rente, w: Wissen): Rentenwerte {
  const jahr = massgebendesJahr(r);
  const [satz = 100] = w.kohorte("besteuerungsanteil", jahr);
  const steuerpflichtigCent = vomHundert(r.rentenbetrag - r.anpassungsbetrag, satz) + r.anpassungsbetrag;
  return {
    name: r.name, art: r.art, beginn: r.beginn, massgebendesJahr: jahr, anteil: satz, rentenbetragCent: r.rentenbetrag, anpassungsbetragCent: r.anpassungsbetrag,
    steuerfreiCent: r.rentenbetrag - steuerpflichtigCent, steuerpflichtigCent,
  };
}
