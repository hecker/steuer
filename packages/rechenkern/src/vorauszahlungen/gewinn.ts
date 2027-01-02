import { nurBetrieb } from "../buchungen/bereich.ts";
import type { Buchhaltung } from "../buchungen/format.ts";
import { jahrVon, monatVon, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, anteil, summe } from "../gemeinsam/geld.ts";
import { unterstuetzteJahre } from "../gemeinsam/wissen.ts";
import { type Euer, berechneEuer } from "../euer/euer.ts";
import { offeneZahlungen } from "../ueberblick/ueberblick.ts";
import { bisMonat, monatsverlauf } from "../ueberblick/verlauf.ts";
import type { Vorauszahlungsdatei } from "./format.ts";

export interface Gewinnschaetzung {
  bisherCent: Cent;
  restCent: Cent;
  /** Für das ganze Jahr */
  gewinnCent: Cent;
  ausBuchungen: boolean;
  /** Aus so vielen Monaten ist der Rest des Jahres hochgerechnet. null: eigener Betrag oder nichts mehr offen */
  hochgerechnetAusMonaten: number | null;
  /** Steht oben beim Ergebnis */
  warnung: string | null;
  rechenweg: string[];
  hinweise: string[];
}

/** Umsatzsteuer ist im Jahr nur ein durchlaufender Posten. Mitten im Jahr verzerrt sie den Gewinn: eingenommen, aber noch nicht gezahlt. */
const UMSATZSTEUER: readonly string[] = ["vereinnahmteUmsatzsteuer", "erstatteteUmsatzsteuer", "vorsteuer", "gezahlteUmsatzsteuer"];

/** Darunter steht die Warnung oben beim Ergebnis. Eigene Grenze, keine Steuerregel. */
const WENIGE_MONATE = 3;

function ohneUmsatzsteuer(euer: Euer): Euer {
  const einnahmen = euer.einnahmen.filter((p) => !UMSATZSTEUER.includes(p.schluessel));
  const ausgaben = euer.ausgaben.filter((p) => !UMSATZSTEUER.includes(p.schluessel));
  return {
    ...euer, einnahmen, ausgaben,
    summeEinnahmen: { ...euer.summeEinnahmen, betragCent: summe(einnahmen.map((p) => p.betragCent)) },
    summeAusgaben: { ...euer.summeAusgaben, betragCent: summe(ausgaben.map((p) => p.betragCent)) },
  };
}

export function schaetzeGewinn(a: Vorauszahlungsdatei, alles: Buchhaltung | null): Gewinnschaetzung {
  const buchhaltung = alles && nurBetrieb(alles);
  const { bis, bisher, rest } = a.gewinn;
  const rechenweg: string[] = [];
  const hinweise: string[] = [];
  /** Jahresbeträge wie die Abschreibung. Sie gehören nicht hochgerechnet. */
  let festCent = 0;
  let laufendCent = bisher ?? 0;
  const letzter = bis === null ? 0 : monatVon(bis);

  if (bis !== null && bisher === null) {
    if (buchhaltung === null) throw new SteuernFehler("„gewinn“, „bisher“ ist null. Dann muss die Buchungsdatei dabei sein: --anlage buchungen.json. Oder trag den bisherigen Gewinn selbst ein.");
    if (a.art === "gesellschaft") throw new SteuernFehler("Den Gewinn einer GmbH oder UG liest das Programm nicht aus den Buchungen, denn mitten im Jahr fehlen dort Abgrenzungen. Trag unter „gewinn“, „bisher“ den Gewinn vor Steuern aus deiner Buchhaltung ein.");
    const jahre = unterstuetzteJahre("euer");
    if (!jahre.includes(a.jahr)) throw new SteuernFehler(`Den Gewinn aus den Buchungen gibt es nur für Jahre mit EÜR: ${jahre.join(", ")}. Trag für ${a.jahr} unter „gewinn“, „bisher“ den bisherigen Gewinn selbst ein.`);
    const ganzesJahr = letzter === 12;
    const voll = berechneEuer(buchhaltung);
    const euer = ganzesJahr ? voll : ohneUmsatzsteuer(voll);
    const verlauf = monatsverlauf(buchhaltung, euer);
    if (verlauf.monate.slice(letzter).some((m) => m.einnahmenCent !== 0 || m.ausgabenCent !== 0)) throw new SteuernFehler(`In der Buchungsdatei stehen Zahlungen nach dem ${tagAlsText(bis)}. Setz „bis“ auf das Ende des letzten vollständig gebuchten Monats, sonst zählen sie doppelt oder gar nicht.`);
    const monate = bisMonat(verlauf, letzter);
    laufendCent = monate.einnahmenCent - monate.ausgabenCent;
    festCent = verlauf.ohneMonat.einnahmenCent - verlauf.ohneMonat.ausgabenCent;
    rechenweg.push(`Gewinn aus den Buchungen bis ${tagAlsText(bis)}${ganzesJahr ? "" : ", ohne Umsatzsteuer"}: ${alsText(laufendCent)}.`);
    if (festCent !== 0) rechenweg.push(`Dazu Beträge, die zu keinem Monat gehören, z. B. Abschreibung und Pauschalen für das ganze Jahr: ${alsText(festCent)}.`);
    if (!ganzesJahr) hinweise.push("Die Umsatzsteuer zählt in der EÜR mit. In dieser Schätzung fehlt sie, weil sie sich über das Jahr fast ausgleicht. Am Jahresende kann der Gewinn deshalb etwas anders aussehen.");
    const offen = offeneZahlungen(buchhaltung).length;
    if (offen > 0) hinweise.push(`${offen} ${offen === 1 ? "Rechnung ist" : "Rechnungen sind"} noch nicht bezahlt und ${offen === 1 ? "fehlt" : "fehlen"} im bisherigen Gewinn. Erwartest du das Geld noch in diesem Jahr, gehört es in „rest“.`);
    hinweise.push(...voll.hinweise);
  } else if (bis !== null) rechenweg.push(`Bisheriger Gewinn bis ${tagAlsText(bis)}, von dir angegeben: ${alsText(laufendCent)}. Er muss ohne Umsatzsteuer sein und vor ${a.art === "person" ? "Einkommensteuer" : "Körperschaftsteuer"} und Gewerbesteuer.`);

  let restCent: Cent;
  let hochgerechnetAusMonaten: number | null = null;
  let warnung: string | null = null;
  if (rest.art === "betrag") {
    restCent = rest.betrag;
    if (letzter < 12) rechenweg.push(`${bis === null ? "Gewinn für das ganze Jahr" : "Gewinn für den Rest des Jahres"}, deine Annahme: ${alsText(restCent)}.`);
  } else {
    const erster = a.beginn === null ? 1 : monatVon(a.beginn);
    const gebucht = letzter - erster + 1;
    const offen = 12 - letzter;
    if (offen > 0 && laufendCent < 0) throw new SteuernFehler(`Bis ${tagAlsText(bis ?? a.stand)} steht ein Verlust von ${alsText(-laufendCent)}. Einen Verlust rechnet das Programm nicht hoch, denn oft steckt ein einmaliger Kauf dahinter. Trag unter „gewinn“, „rest“ den Betrag ein, den du für die übrigen ${offen} Monate erwartest.`);
    restCent = anteil(laufendCent, offen, gebucht);
    if (offen > 0) {
      hochgerechnetAusMonaten = gebucht;
      if (gebucht < WENIGE_MONATE) warnung = `ACHTUNG, sehr unsicher: Das ganze Jahr ist aus nur ${gebucht === 1 ? "einem Monat" : `${gebucht} Monaten`} hochgerechnet. Ein einziger großer Auftrag oder Einkauf macht alle Beträge falsch. Besser: unter „rest“ einen eigenen Betrag eintragen.`;
      rechenweg.push(`Annahme: Es geht so weiter wie bisher. ${alsText(laufendCent)} ÷ ${gebucht} ${gebucht === 1 ? "Monat" : "Monate"} × ${offen} ${offen === 1 ? "Monat" : "Monate"} = ${alsText(restCent)}.`);
      hinweise.push("Hochgerechnet wird der Durchschnitt der gebuchten Monate. Gab es einen einmaligen großen Auftrag oder schwankt dein Geschäft über das Jahr, trag unter „rest“ lieber einen eigenen Betrag ein.");
      if (a.beginn !== null && !a.beginn.endsWith("-01")) hinweise.push("Der erste Monat zählt beim Hochrechnen als ganzer Monat, auch wenn du mitten im Monat begonnen hast. Der Gewinn kann dadurch zu niedrig geschätzt sein.");
    }
  }
  const gewinnCent = laufendCent + festCent + restCent;
  rechenweg.push(`Erwarteter Gewinn ${a.jahr}: ${alsText(gewinnCent)}.`);
  return { bisherCent: laufendCent + festCent, restCent, gewinnCent, ausBuchungen: bis !== null && bisher === null, hochgerechnetAusMonaten, warnung, rechenweg, hinweise };
}

export function pruefeBuchhaltung(a: Vorauszahlungsdatei, { firma, jahr }: Buchhaltung): void {
  const fehler: string[] = [];
  if (jahr !== a.jahr) fehler.push(`Die Buchungsdatei ist für ${jahr}, die Vorauszahlungsdatei für ${a.jahr}. Beide müssen dasselbe Jahr haben.`);
  if (firma.name !== a.betrieb) fehler.push(`Die Buchungsdatei gehört zu „${firma.name}“, die Vorauszahlungsdatei zu „${a.betrieb}“. Der Name muss genau gleich sein.`);
  if (firma.ende) fehler.push("In der Buchungsdatei steht ein Ende der Tätigkeit. Das wird hier nicht unterstützt. Bitte an eine Steuerberatung wenden.");
  const gesellschaft = firma.rechtsform === "ug" || firma.rechtsform === "gmbh";
  if (gesellschaft !== (a.art === "gesellschaft")) fehler.push(`„art“ passt nicht zur Rechtsform in der Buchungsdatei („${firma.rechtsform}“).`);
  if (firma.rechtsform === "gbr") fehler.push("In der Buchungsdatei steht „gbr“. Der Gewinn einer GbR gehört mehreren Personen. Das wird bei den Vorauszahlungen nicht unterstützt. Den Anteil jeder Person zeigt der Befehl „feststellung“.");
  if (firma.rechtsform === "freiberufler" && a.gewerbesteuer !== null) fehler.push("In der Buchungsdatei steht „freiberufler“. Freie Berufe zahlen keine Gewerbesteuer. Ob du einen freien Beruf oder ein Gewerbe hast, entscheidet das Finanzamt (§ 15 Abs. 2, § 18 EStG).");
  if (firma.rechtsform === "einzelunternehmen" && a.gewerbesteuer === null) fehler.push("In der Buchungsdatei steht „einzelunternehmen“. Dann fehlt „gewerbesteuer“, auch wenn bisher nichts zu zahlen war.");
  const neu = firma.gruendung !== null && jahrVon(firma.gruendung) === a.jahr ? firma.gruendung : null;
  if (neu !== a.beginn) fehler.push(`„beginn“ passt nicht zur Buchungsdatei: Dort ${neu === null ? `steht kein Beginn in ${a.jahr}` : `begann die Tätigkeit am ${tagAlsText(neu)}`}.`);
  if (fehler.length > 0) throw new SteuernFehler(fehler);
}
