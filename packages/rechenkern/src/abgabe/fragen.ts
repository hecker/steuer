/** Offene Fragen aus „offene-punkte….md“ neben einer Datei. */
import { LIQUIDATION_FORMAT } from "../liquidation/format.ts";
import { ANLAGE_KAP_FORMAT } from "../anlage-kap/format.ts";
import { ANTEILSTAUSCH_FORMAT } from "../anteilstausch/format.ts";
import { AUSKUNFT_FORMAT } from "../auskunft/format.ts";
import type { Tag } from "../gemeinsam/datum.ts";
import { GEWST_FORMAT } from "../gewerbesteuer/format.ts";
import { IMMOBILIENVERKAUF_FORMAT } from "../immobilienverkauf/format.ts";
import { KRYPTO_FORMAT } from "../krypto/format.ts";
import { OFFENLEGUNG_FORMAT } from "../offenlegung/format.ts";
import { SCHENKUNG_FORMAT } from "../schenkung/format.ts";
import { leseZeitraum } from "../umsatzsteuer/zeitraum.ts";
import { VERMIETUNG_FORMAT } from "../vermietung/format.ts";
import { FESTSTELLUNG_FORMAT } from "../feststellung/format.ts";
import { VERMIETUNGEN_FORMAT } from "../vermietung/objekte-format.ts";

/** Jede Datei, die so beginnt, zählt. Ein unbekannter Zusatz im Namen darf keine Frage verstecken. */
export const FRAGENDATEI = /^offene-punkte.*\.md$/i;

/** Jeder Listenpunkt ist eine Frage, `[x]` heißt erledigt. Anderer Text geht nicht verloren, nur Überschriften fallen weg. */
export function leseFragen(text: string): string[] {
  const fragen: { text: string; erledigt: boolean }[] = [];
  let anschluss = false;
  for (const zeile of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const inhalt = zeile.trim();
    if (inhalt === "" || /^#{1,6}\s/.test(inhalt)) {
      anschluss = false;
      continue;
    }
    const punkt = /^(?:[-*+]|\d+[.)])\s+(?:\[([ xX])\]\s*)?(.*)$/.exec(inhalt);
    const letzte = fragen.at(-1);
    if (punkt) fragen.push({ text: punkt[2] ?? "", erledigt: (punkt[1] ?? " ") !== " " });
    else if (anschluss && letzte) letzte.text += ` ${inhalt}`;
    else fragen.push({ text: inhalt, erledigt: false });
    anschluss = true;
  }
  return fragen.filter((f) => !f.erledigt && f.text !== "").map((f) => f.text);
}

/** Erster Tag des Zeitraums, mit dem eine Frage beginnt, z. B. „2026-10: Bahnfahrt“. null: Sie gilt für das ganze Jahr. */
export function frageAb(frage: string): Tag | null {
  const zeitraum = /^(\d{4}-(?:0[1-9]|1[0-2]|Q[1-4])):/.exec(frage)?.[1];
  return zeitraum === undefined ? null : leseZeitraum(zeitraum).von;
}

/** Listen mit diesem Zusatz im Namen betreffen nur diese Dateien. Ein anderer Zusatz zählt immer. */
const THEMEN: Readonly<Record<string, readonly string[]>> = {
  schenkung: [SCHENKUNG_FORMAT], offenlegung: [OFFENLEGUNG_FORMAT], gewerbesteuer: [GEWST_FORMAT], auskunft: [AUSKUNFT_FORMAT],
  geldanlage: [KRYPTO_FORMAT, ANLAGE_KAP_FORMAT], vermietung: [VERMIETUNG_FORMAT, VERMIETUNGEN_FORMAT], immobilienverkauf: [IMMOBILIENVERKAUF_FORMAT], anteilstausch: [ANTEILSTAUSCH_FORMAT], liquidation: [LIQUIDATION_FORMAT], feststellung: [FESTSTELLUNG_FORMAT],
};

/** Gehört die Liste zu dem, was abgegeben wird? Nur ein anderes Jahr oder ein bekanntes anderes Thema schließt sie aus. `mitDepot`: eine Holding mit Aktien, Fonds oder Krypto. */
export function fragenBetreffen(name: string, jahr: number | null, formate: ReadonlySet<string>, mitDepot = false): boolean {
  const zusatz = /^offene-punkte-(.+)\.md$/i.exec(name)?.[1]?.toLowerCase();
  if (zusatz === undefined) return true;
  if (/^\d{4}$/.test(zusatz)) return jahr === null || Number(zusatz) === jahr;
  const thema = Object.hasOwn(THEMEN, zusatz) ? THEMEN[zusatz] : undefined;
  if (mitDepot && zusatz === "geldanlage") return true;
  return thema === undefined || thema.some((f) => formate.has(f));
}
