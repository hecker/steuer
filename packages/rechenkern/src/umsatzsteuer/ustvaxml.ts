import type { Firma } from "../buchungen/format.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsEingabe } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import type { Voranmeldung } from "./voranmeldung.ts";

export const USTVA_XML_HINWEIS = "Die Datei füllt nur das Formular in „Mein ELSTER“, sie wird nicht versendet. Geprüft ist sie gegen das amtliche Schema, mit „Mein ELSTER“ noch nicht ausprobiert. Vergleiche dort jede Kennzahl und Kennzahl 83 mit dem Programm, bevor du sendest. Sie gilt nur für die erste Meldung des Zeitraums, nicht für eine Berichtigung.";

/** Diese Felder nehmen volle Euro, alle anderen Cent. */
const VOLLE_EURO: ReadonlySet<string> = new Set(["21", "41", "43", "45", "46", "48", "60", "81", "84", "86", "89", "93"]);
/** Bemessungsgrundlage und Steuer, die nur gemeinsam stehen dürfen */
const PARTNER: Readonly<Record<string, string>> = { 46: "47", 47: "46", 84: "85", 85: "84" };

/**
 * Voranmeldung als XML-Datei zum Hochladen in „Mein ELSTER“. Ohne Kennzahl 09 (Hersteller-ID) und Datenlieferant:
 * Übernommen wird nur, was unter „Steuerfall“ steht, und daraus Kennzahl 09 nicht.
 */
export function erstelleVoranmeldungXml(v: Voranmeldung, firma: Firma): string {
  // Jedes Jahr hat ein eigenes Schema. Ohne belegtes Schema entsteht keine Datei.
  const schema = ladeWissen("umsatzsteuer", v.jahr).datei.werte.elsterSchema;
  if (schema?.status !== "belegt" || schema.wert === null) throw new SteuernFehler(`Für ${v.jahr} ist das amtliche Format der XML-Datei noch nicht belegt. Bitte die Kennzahlen von Hand in „Mein ELSTER“ eintragen.`);
  if (!v.abgabe.noetig) throw new SteuernFehler(`Keine XML-Datei: ${v.abgabe.grund}`);
  if (!firma.steuernummer) throw new SteuernFehler("firma: Für die XML-Datei fehlt „steuernummer“: die 13-stellige Nummer aus „Mein ELSTER“, nur Ziffern.");

  const betrag = new Map<string, Cent>(v.positionen.map((p) => [p.kennzahl, p.betragCent]));
  // Eine 0 löst bei der amtlichen Prüfung einen Hinweis aus. Kennzahl 83 ist immer Pflicht.
  const felder = [...betrag].filter(([kz, cent]) => kz === "83" || cent !== 0 || (betrag.get(PARTNER[kz] ?? "") ?? 0) !== 0);
  const wert = (kz: string, cent: Cent): string => (VOLLE_EURO.has(kz) ? String(cent / 100) : alsEingabe(cent).replace(",", "."));
  const ende = v.zeitraum.schluessel.slice(5);
  return [
    '<?xml version="1.0" encoding="ISO-8859-15" standalone="no"?>',
    `<Anmeldungssteuern xmlns="http://finkonsens.de/elster/elsteranmeldung/ustva/v${schema.wert}" version="${schema.wert}">`,
    "  <Steuerfall>",
    "    <Umsatzsteuervoranmeldung>",
    `      <Jahr>${v.jahr}</Jahr>`,
    `      <Zeitraum>${ende.replace("Q", "4")}</Zeitraum>`,
    `      <Steuernummer>${firma.steuernummer}</Steuernummer>`,
    ...felder.sort(([a], [b]) => Number(a) - Number(b)).map(([kz, cent]) => `      <Kz${kz}>${wert(kz, cent)}</Kz${kz}>`),
    "    </Umsatzsteuervoranmeldung>",
    "  </Steuerfall>",
    "</Anmeldungssteuern>",
    "",
  ].join("\n");
}
