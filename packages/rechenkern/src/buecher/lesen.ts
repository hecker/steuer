import { FORMAT } from "../buchungen/format.ts";
import { leseJson } from "../buchungen/json.ts";
import { istObjekt, leseBuchhaltung } from "../buchungen/lesen.ts";
import { type Tag, monatsende, tag } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { GMBH_FORMAT } from "../gmbh/format.ts";
import { leseAbschlussangaben } from "../gmbh/lesen.ts";
import { HOLDING_FORMAT } from "../holding/format.ts";
import { leseHolding } from "../holding/lesen.ts";
import type { Jahresdateien } from "./format.ts";

const BRAUCHT = "Nötig ist eine Holdingdatei allein oder eine Buchungsdatei zusammen mit der Abschlussdatei. Im Terminal steht die Abschlussdatei hinter --angaben, beim Vorjahr hinter einem zweiten --vorjahr.";

/** Die Dateien eines Jahres, in beliebiger Reihenfolge. `laufend`: Werte zum 31.12. dürfen fehlen. */
export function leseJahresdateien(inhalte: readonly string[], { laufend = false }: { laufend?: boolean } = {}): Jahresdateien {
  const nach = new Map<string, string>();
  for (const inhalt of inhalte) {
    const daten = leseJson(inhalt);
    const format = istObjekt(daten) ? String(daten["format"]) : "";
    if (nach.has(format)) throw new SteuernFehler(`Zwei Dateien haben dasselbe Format „${format}“. ${BRAUCHT}`);
    nach.set(format, inhalt);
  }
  const [holding, buchungen, abschluss] = [HOLDING_FORMAT, FORMAT, GMBH_FORMAT].map((f) => nach.get(f));
  if (holding !== undefined && nach.size === 1) return { art: "holding", holding: leseHolding(holding, { laufend }), hinweise: [] };
  if (buchungen === undefined || abschluss === undefined || nach.size !== 2) throw new SteuernFehler(`Die Dateien passen nicht zusammen. ${BRAUCHT}`);
  const { buchhaltung, hinweise } = leseBuchhaltung(buchungen);
  return { art: "gmbh", buchhaltung, angaben: leseAbschlussangaben(abschluss, { laufend }), hinweise };
}

/** „2026-06“ wird zum 30.06.2026. */
export function monatsstand(text: string): Tag {
  const teile = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(text);
  if (!teile) throw new SteuernFehler(`„${text}“ ist kein Monat. Erwartet wird z. B. 2026-06 für den Stand am 30.06.2026.`);
  return monatsende(tag(Number(teile[1]), Number(teile[2]), 1));
}
