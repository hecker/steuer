/**
 * Die Belegliste einer Ablage: Nummer, Dateiname und Prüfsumme je Beleg. Zu welcher Buchung ein Beleg gehört, steht nur im Feld „beleg“ der Buchung.
 * Ein Beleg ist sein Inhalt: Dieselbe Datei unter anderem Namen ist derselbe Beleg.
 */
import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { type Tag, istTag } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";

export const BELEGLISTE_FORMAT = "steuern-belege/1";
export const BELEGLISTE_DATEI = "belegliste.json";

export interface Ablagebeleg {
  /** Fortlaufend ab 1, wird nie neu vergeben */
  nummer: number;
  /** Name in der Ablage, z. B. „Beleg0007_rechnung.pdf“ */
  datei: string;
  /** Name vor dem Aufnehmen */
  original: string;
  sha256: string;
  aufgenommenAm: Tag;
}

export interface Belegliste { format: typeof BELEGLISTE_FORMAT; belege: Ablagebeleg[] }

/** Ohne Trennzeichen vor der Nummer: So hält der Kontoabgleich sie nie für eine Rechnungsnummer. */
export const belegkennung = (nummer: number): string => `Beleg${String(nummer).padStart(4, "0")}`;

/** Viele Dateisysteme erlauben 255 Byte je Name. Der volle Name steht unter „original“. */
const HOECHSTENS_BYTES = 200;
const bytesVon = (zeichen: string): number => {
  const c = zeichen.codePointAt(0) ?? 0;
  return c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
};
function dateiname(nummer: number, original: string): string {
  const name = original.normalize("NFC");
  const punkt = name.lastIndexOf(".");
  const [stamm, endung] = punkt > 0 ? [name.slice(0, punkt), name.slice(punkt)] : [name, ""];
  let bytes = 0;
  const kurz = [...stamm].filter((z) => (bytes += bytesVon(z)) <= HOECHSTENS_BYTES).join("");
  return `${belegkennung(nummer)}_${kurz}${endung}`;
}

export function leseBelegliste(json: string): Belegliste {
  const daten = leseJson(json);
  if (!istObjekt(daten) || daten["format"] !== BELEGLISTE_FORMAT || !Array.isArray(daten["belege"])) throw new SteuernFehler(`„${BELEGLISTE_DATEI}“ ist keine Belegliste. Erwartet wird "format": "${BELEGLISTE_FORMAT}".`);
  const belege = daten["belege"].map((b: unknown, i): Ablagebeleg => {
    const { nummer, datei, original, sha256, aufgenommenAm } = istObjekt(b) ? b : {};
    const gut = typeof nummer === "number" && Number.isSafeInteger(nummer) && nummer > 0 && typeof datei === "string" && datei.startsWith(`${belegkennung(nummer)}_`) && !/[/\\\0]/.test(datei)
      && typeof original === "string" && typeof sha256 === "string" && /^[0-9a-f]{64}$/.test(sha256) && typeof aufgenommenAm === "string" && istTag(aufgenommenAm);
    if (!gut) throw new SteuernFehler(`„${BELEGLISTE_DATEI}“: Der ${i + 1}. Eintrag ist beschädigt. Die Datei schreibt nur das Programm. Hol sie aus einer Sicherung zurück.`);
    return { nummer, datei, original, sha256, aufgenommenAm };
  });
  for (const feld of ["nummer", "sha256"] as const) {
    if (new Set(belege.map((b) => b[feld])).size < belege.length) throw new SteuernFehler(`„${BELEGLISTE_DATEI}“: „${feld}“ kommt mehrfach vor. Hol die Datei aus einer Sicherung zurück.`);
  }
  return { format: BELEGLISTE_FORMAT, belege };
}

export interface Eingang { pfad: string; sha256: string }
export interface Ablageplan {
  neu: (Ablagebeleg & { quelle: string })[];
  /** Gleicher Inhalt wie ein Beleg der Ablage oder wie eine andere Datei im Eingang */
  schonDa: { quelle: string; nummer: number; datei: string }[];
}

/** Vergibt die nächsten Nummern in der Reihenfolge des Eingangs. */
export function planeAblage(liste: Belegliste, eingang: readonly Eingang[], heute: Tag): Ablageplan {
  const bekannt = new Map(liste.belege.map((b) => [b.sha256, b]));
  let nummer = liste.belege.reduce((max, b) => Math.max(max, b.nummer), 0);
  const plan: Ablageplan = { neu: [], schonDa: [] };
  for (const { pfad, sha256 } of eingang) {
    const da = bekannt.get(sha256);
    if (da) {
      plan.schonDa.push({ quelle: pfad, nummer: da.nummer, datei: da.datei });
      continue;
    }
    const original = pfad.slice(pfad.lastIndexOf("/") + 1);
    nummer++;
    const beleg = { nummer, datei: dateiname(nummer, original), original, sha256, aufgenommenAm: heute };
    bekannt.set(sha256, beleg);
    plan.neu.push({ ...beleg, quelle: pfad });
  }
  return plan;
}
