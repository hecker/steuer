import { SteuernFehler } from "../gemeinsam/fehler.ts";
import type { ZmMeldung, ZusammenfassendeMeldung } from "./zusammenfassend.ts";

export const ZM_CSV_HINWEIS = "Die Datei füllt nur die Zeilen im Formular in „Mein ELSTER“, sie wird nicht versendet. Aufgebaut ist sie nach der ELSTER-Hilfe, mit „Mein ELSTER“ noch nicht ausprobiert. Zeitraum und eigene USt-IdNr. trägst du dort selbst ein. Vergleiche jede Zeile mit dem Programm, bevor du sendest. Sie gilt nur für die erste Meldung des Zeitraums, nicht für eine Berichtigung.";

// Aufbau laut ELSTER-Hilfe „Import von Meldelisten“, CSV-Version 3.0: https://www.elster.de/eportal/helpGlobal?themaGlobal=zmdo_import_eop
const KOPF = ["#v3.0", "#ve3.2.1", "Umsatzsteuer-Identifikationsnummer (USt-IdNr.),Summe (Euro),Art der Leistung"];
const MAX_ZEILEN = 1500;
const ART = { ware: "L", leistung: "S" } as const;

/** Die eine Meldung, die in die Datei kommt. Ein Quartal kann mehrere enthalten, eine Datei nur eine. */
export function meldungFuerCsv(zm: ZusammenfassendeMeldung): ZmMeldung {
  const [meldung, ...weitere] = zm.meldungen.filter((m) => m.noetig);
  if (!meldung) throw new SteuernFehler(`Keine CSV-Datei: ${zm.abgabe.grund}`);
  if (weitere.length > 0) {
    throw new SteuernFehler(`${zm.zeitraum.bezeichnung} hat mehrere Meldungen: ${[meldung, ...weitere].map((m) => `${m.bezeichnung} (--zeitraum ${m.bis.slice(0, 7)})`).join(", ")}. Jede braucht eine eigene Datei, gib deshalb den Monat an.`);
  }
  return meldung;
}

/** Zusammenfassende Meldung als CSV-Datei für die Importfunktion in „Mein ELSTER“ */
export function erstelleZmCsv(zm: ZusammenfassendeMeldung): string {
  const { zeilen } = meldungFuerCsv(zm);
  const fehler: string[] = [];
  const nennen = (liste: typeof zeilen): string => [...new Set(liste.map((z) => z.ustId))].join(", ");
  const mitCent = zeilen.filter((z) => z.eingabe === null);
  if (mitCent.length > 0) fehler.push(`Keine CSV-Datei: Die Summe hat Cent, die Meldung nimmt nur ganze Euro: ${nennen(mitCent)}. Ob du abschneidest oder rundest, sagt keine der amtlichen Quellen. Frag das Bundeszentralamt und trag die Zeilen von Hand ein.`);
  const falsch = zeilen.filter((z) => !z.aufbauPasst || z.ustId.length < 7 || z.ustId.length > 14);
  if (falsch.length > 0) fehler.push(`Keine CSV-Datei: Diese USt-IdNrn. passen nicht zum amtlichen Aufbau oder zur Importfunktion (7 bis 14 Zeichen): ${nennen(falsch)}.`);
  if (zeilen.length > MAX_ZEILEN) fehler.push(`Keine CSV-Datei: Die Importfunktion nimmt höchstens ${MAX_ZEILEN} Zeilen, es sind ${zeilen.length}.`);
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  return [...KOPF, ...zeilen.map((z) => [z.ustId, z.eingabe, ART[z.art]].join(","))].join("\n");
}
