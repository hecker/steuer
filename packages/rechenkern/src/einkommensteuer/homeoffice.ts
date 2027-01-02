import { gesperrteZeiten, schnitt, zuVieleTage } from "../arbeitszimmer/anteil.ts";
import { tagAlsText } from "../gemeinsam/datum.ts";
import type { Personenanlagen } from "./anlagen.ts";

/**
 * Tagespauschale und Arbeitszimmer über alle Tätigkeiten einer Person. Hier, und nur hier, treffen die Dateien zusammen:
 * Der Höchstbetrag gilt für alles zusammen (BMF-Schreiben vom 15.08.2023, Rn. 28 und 29), und neben einem Arbeitszimmer gibt es für dieselbe Zeit keine Tage (Rn. 39).
 */
export function pruefeHomeoffice({ name, lohn, betrieb, beteiligungen }: Pick<Personenanlagen, "lohn" | "betrieb" | "beteiligungen"> & { name: string }, fehler: string[]): void {
  const imBetrieb = betrieb?.buchhaltung.buchungen.reduce((s, b) => s + (b.art === "homeoffice" ? b.tage : 0), 0) ?? 0;
  const andere = [
    ...(imBetrieb > 0 ? [{ datei: "Buchungsdatei", tage: imBetrieb }] : []),
    ...beteiligungen.filter((b) => b.anteil.homeofficeTage > 0).map((b) => ({ datei: `Feststellungsdatei „${b.feststellung.name}“`, tage: b.anteil.homeofficeTage })),
  ];
  if (andere.length > 1) fehler.push(`${name}: Tage im Homeoffice stehen in mehreren Dateien (${andere.map((a) => a.datei).join(", ")}). Die Tagespauschale und ihr Höchstbetrag gelten für alle Tätigkeiten zusammen (§ 4 Abs. 5 Satz 1 Nr. 6c EStG). Die Aufteilung zwischen Betrieb und Gesellschaften wird nicht unterstützt. Trag alle Tage bei einer Tätigkeit ein, jeden nur einmal.`);
  const tage = andere.reduce((s, a) => s + a.tage, 0);
  if (lohn && (lohn.homeofficeTage > 0 || lohn.homeofficeAndere > 0) && andere.length <= 1 && lohn.homeofficeAndere !== tage) {
    fehler.push(tage > 0
      ? `${name}: Die Tagespauschale und ihr Höchstbetrag gelten für alle Tätigkeiten zusammen (§ 4 Abs. 5 Satz 1 Nr. 6c, § 9 Abs. 5 EStG). In der ${andere[0]?.datei ?? ""} stehen ${tage} Tage. Trag diese Zahl in der Datei zur Anlage N unter „homeoffice“ bei „tageAndereTaetigkeit“ ein, dort steht ${lohn.homeofficeAndere}. Zähl jeden Kalendertag nur bei einer Tätigkeit.`
      : `${name}: In der Datei zur Anlage N steht bei „tageAndereTaetigkeit“ ${lohn.homeofficeAndere}, in den anderen Dateien gibt es aber keine Tage im Homeoffice. Was stimmt?`);
  }
  const zimmer = betrieb?.buchhaltung.arbeitszimmer;
  const jahr = betrieb?.buchhaltung.jahr;
  const gesperrt = zimmer && jahr ? gesperrteZeiten(zimmer, jahr) : [];
  if (jahr && tage > 0 && lohn && lohn.homeofficeTage > 0) {
    const imBetriebJeZeit = betrieb.buchhaltung.buchungen.flatMap((b) => (b.art === "homeoffice" ? [{ tage: b.tage, zeitraum: b.zeitraum ?? null }] : []));
    const zuViel = zuVieleTage([...imBetriebJeZeit, { tage: lohn.homeofficeTage, zeitraum: lohn.homeofficeZeitraum }], gesperrt, jahr);
    if (zuViel) fehler.push(`${name}: In Buchungsdatei und Anlage N stehen vom ${tagAlsText(zuViel.zeit.von)} bis ${tagAlsText(zuViel.zeit.bis)} zusammen ${zuViel.tage} Tage im Homeoffice, möglich sind${gesperrt.length > 0 ? " neben dem Arbeitszimmer" : ""} nur ${zuViel.moeglich}. Zähl jeden Kalendertag nur bei einer Tätigkeit.`);
  }
  if (!zimmer || gesperrt.length === 0) return;
  const gesellschaften = beteiligungen.filter((b) => b.anteil.homeofficeTage > 0);
  if (gesellschaften.length > 0) fehler.push(`${name}: In der Buchungsdatei steht ein Arbeitszimmer, in der Feststellungsdatei „${gesellschaften[0]?.feststellung.name ?? ""}“ stehen Tage im Homeoffice. Beides zusammen wird nicht unterstützt, weil dort der Zeitraum der Tage fehlt. Bitte an eine Steuerberatung wenden.`);
  if (!lohn || lohn.homeofficeTage === 0) return;
  const zeitraum = lohn.homeofficeZeitraum;
  if (zeitraum === null) {
    fehler.push(`${name}: In der Buchungsdatei steht ein Arbeitszimmer. Für dieselbe Zeit gibt es daneben keine Tagespauschale, auch nicht bei einer Anstellung (§ 4 Abs. 5 Satz 1 Nr. 6c Satz 3 EStG). Galt das Arbeitszimmer das ganze Jahr, trag in der Datei zur Anlage N bei den Tagen 0 ein. Sonst trag dort unter „homeoffice“ den „zeitraum“ ohne Arbeitszimmer ein.`);
    return;
  }
  const doppelt = gesperrt.map((g) => schnitt(zeitraum, g)).find((g) => g !== null);
  if (doppelt) fehler.push(`${name}: Der „zeitraum“ der Tage im Homeoffice in der Datei zur Anlage N überschneidet sich mit dem Arbeitszimmer in der Buchungsdatei (ab ${tagAlsText(doppelt.von)}). Für dieselbe Zeit gibt es nur eines von beiden.`);
}
