import { type Tag, jahrVon, monatsende, monatVon, tag } from "../gemeinsam/datum.ts";
import { type Cent, alsText, anteil, prozent, summe } from "../gemeinsam/geld.ts";
import { ladeAbzugsgrenzen, ladeWissen, unterstuetzteJahre } from "../gemeinsam/wissen.ts";
import { letzteNutzung } from "./abgang.ts";
import type { Anlage, Ausgabe, Buchhaltung, Firma, GemischtesGeraet } from "./format.ts";
import { kleinBeimKauf } from "./kaufstatus.ts";

/** Kategorien laufender Kosten, die sich nach einem Prozentsatz teilen lassen. Räume, Reisen und Fahrzeuge folgen eigenen Regeln. */
export const TEILBARE_KATEGORIEN: ReadonlySet<string> = new Set(["telekommunikation", "edv", "arbeitsmittel", "reparatur", "mieteBeweglich", "beitraege", "uebrige"]);

/** Vorsteuer, die aus diesem Beleg abgezogen werden darf. Bei gemischter Nutzung nur der zugeordnete Teil. */
export function abziehbareVorsteuer(firma: Firma, b: Ausgabe | Anlage, steuer: Cent = b.steuer): Cent {
  if (kleinBeimKauf(firma, b) || !b.vorsteuerabzug) return 0;
  if (b.art === "ausgabe" && b.vorsteuerAnteil) return anteil(steuer, b.vorsteuerAnteil.zaehler, b.vorsteuerAnteil.nenner);
  if (b.art === "ausgabe") return b.gemischteNutzung ? prozent(steuer, b.gemischteNutzung.betrieblichProzent) : steuer;
  switch (b.gemischteNutzung?.umsatzsteuer) {
    case undefined:
    case "ganz": return steuer;
    case "anteilig": return prozent(steuer, b.gemischteNutzung?.umsatzsteuerProzent ?? 0);
    case "keine": return 0;
  }
}

/** Anteil gemischter laufender Kosten, der in der EÜR zählt: unter 10 % privat gilt alles als betrieblich. */
export function abzugProzent(b: Ausgabe, jahr: number): number {
  const p = b.gemischteNutzung?.betrieblichProzent ?? 100;
  return 100 - p < ladeAbzugsgrenzen(jahr).wert("gemischteKostenMindestanteil") ? 100 : p;
}

export interface Wertabgabe {
  /** letzter Tag des Monats, in dem die Steuer entsteht */
  datum: Tag;
  betrag: Cent;
}

/**
 * Privatnutzung eines Geräts, das ganz dem Unternehmen zugeordnet ist (§ 3 Abs. 9a Nr. 1 UStG), je Monat des Jahres.
 * Grundlage ist der private Anteil am Nettopreis. Ab 500 € wird er gleichmäßig verteilt (§ 10 Abs. 4 Satz 1 Nr. 2 UStG).
 */
export function wertabgaben(firma: Firma, b: Anlage, jahr: number): Wertabgabe[] {
  const g = b.gemischteNutzung;
  // Wer jetzt Kleinunternehmer ist, versteuert auch die private Nutzung nicht (§ 19 Abs. 1 UStG).
  if (g?.umsatzsteuer !== "ganz" || firma.umsatzsteuer === "kleinunternehmer" || abziehbareVorsteuer(firma, b) === 0) return [];
  const grundlage = b.netto - prozent(b.netto, g.betrieblichProzent);
  return verteile(b, grundlage, (g.verteilungJahre ?? 0) * 12, jahr);
}

/** Verteilt den privaten Teil des Kaufpreises auf Monate. Unter 500 € zählt er ganz im Monat des Kaufs. */
export function verteile(b: Anlage, grundlage: Cent, monate: number, jahr: number): Wertabgabe[] {
  const kauf = b.leistungsdatum;
  if (b.netto < ladeWissen("umsatzsteuer", jahr).wert("wertabgabeVerteilungAb")) {
    return jahrVon(kauf) === jahr ? [{ datum: monatsende(kauf), betrag: grundlage }] : [];
  }
  // § 45 UStDV: Endet der Zeitraum vor dem 16. eines Monats, zählt dieser Monat nicht mit. Dann beginnt er mit dem Kaufmonat.
  const start = Number(kauf.slice(8)) <= 16 ? 0 : 1;
  return Array.from({ length: monate }, (_, i) => ({
    datum: monatsende(tag(jahrVon(kauf), monatVon(kauf), 1), start + i),
    betrag: anteil(grundlage, i + 1, monate) - anteil(grundlage, i, monate),
  })).filter((w) => jahrVon(w.datum) === jahr && w.datum <= (letzteNutzung(b) ?? w.datum));
}

/** Prüft die Angaben zur gemischten Nutzung gegen die Grenzen des Jahres. */
export function pruefeGemischt({ jahr, firma, buchungen }: Buchhaltung, fehler: string[], hinweise: string[]): void {
  const ust = ladeWissen("umsatzsteuer", jahr);
  const mitEuer = unterstuetzteJahre("euer").includes(jahr);
  if (!mitEuer && buchungen.some((b) => b.art === "anlage" && b.gemischteNutzung)) {
    hinweise.push(`Geräte mit privater Nutzung: Geprüft ist nur die Umsatzsteuer. Die EÜR gibt es für ${jahr} noch nicht, deshalb ist „einkommensteuer“ nicht geprüft.`);
  }

  for (const b of buchungen) {
    if ((b.art !== "ausgabe" && b.art !== "anlage") || !b.gemischteNutzung) continue;
    const melde = (text: string): void => { fehler.push(`Buchung „${b.id}“: ${text}`); };
    const p = b.gemischteNutzung.betrieblichProzent;
    if (firma.rechtsform === "ug" || firma.rechtsform === "gmbh") {
      melde("„gemischteNutzung“ gibt es nur bei Einzelunternehmen und Freiberuflern. Nutzt jemand ein Gerät der UG oder GmbH privat, gelten andere Regeln (Lohn oder verdeckte Gewinnausschüttung). Nicht unterstützt.");
      continue;
    }
    if (/^(13b|eu-erwerb)/.test(b.steuerfall)) {
      melde("Gemischte Nutzung mit § 13b-Steuer oder EU-Erwerb wird nicht unterstützt. Die Steuer entsteht auch auf den privaten Teil (§ 13b Abs. 5 UStG), abziehbar ist sie nur für den betrieblichen. Nicht nur den betrieblichen Teil buchen, sonst fehlt Steuer.");
      continue;
    }
    if (b.art === "ausgabe") {
      const grenze = ladeAbzugsgrenzen(jahr).wert("gemischteKostenMindestanteil");
      if (p < grenze) melde(`Bei weniger als ${grenze} % betrieblicher Nutzung sind gemischte Kosten nicht abziehbar. Die Buchung weglassen, bei Zahlung vom Geschäftskonto ist sie eine „privatentnahme“.`);
      continue;
    }

    const g = b.gemischteNutzung;
    const neu = jahrVon(b.leistungsdatum) >= jahr;
    if (mitEuer) pruefeEinkommensteuer(b, g, jahr, neu, melde, hinweise);

    if (kleinBeimKauf(firma, b)) {
      if (g.umsatzsteuer !== "keine") melde(`Kleinunternehmer ziehen keine Vorsteuer ab. Bitte „umsatzsteuer“: „keine“ eintragen.${b.kaufAlsKleinunternehmer === null && !neu ? " Warst du beim Kauf noch keiner, trag „kaufAlsKleinunternehmer“: false ein." : ""}`);
      continue;
    }
    if (g.umsatzsteuer === "keine") continue;
    // Nur bei „anteilig“ ist der Anteil beim Kauf bekannt. Bei „ganz“ steht in späteren Jahren nur der Anteil dieses Jahres in der Datei.
    const kaufProzent = g.umsatzsteuerProzent ?? p;
    const grenze = ust.wert("unternehmenMindestanteil");
    if (!b.vorsteuerabzug) melde("Ohne abziehbare Vorsteuer (Rechnung ohne Umsatzsteuer oder „vorsteuerabzug“: false) bitte „umsatzsteuer“: „keine“ eintragen.");
    // § 15 Abs. 1 Satz 2 UStG betrifft den Kauf, maßgeblich ist das erste Jahr (UStAE 15.2c Abs. 12). Später sinkende Nutzung hebt die Zuordnung nicht auf.
    if ((neu || g.umsatzsteuer === "anteilig") && kaufProzent < grenze) melde(`Bei weniger als ${grenze} % betrieblicher Nutzung gibt es aus dem Kauf keine Vorsteuer. Bitte „umsatzsteuer“: „keine“ eintragen.`);
    if (neu) hinweise.push(`„${b.id}“: Halte die Zuordnung für die Umsatzsteuer schriftlich fest. Spätester Tag ist die gesetzliche Abgabefrist der Umsatzsteuererklärung für ${jahrVon(b.leistungsdatum)}, ohne Verlängerung.`);

    if (!neu && g.umsatzsteuer === "ganz" && p < grenze) {
      hinweise.push(`„${b.id}“ wird nur noch zu ${p} % betrieblich genutzt. Es bleibt dem Unternehmen zugeordnet, die private Nutzung wird weiter versteuert. Das setzt voraus, dass es im Jahr des Kaufs mindestens ${grenze} % waren.`);
    }

    if (g.umsatzsteuer === "anteilig") {
      if (p < kaufProzent) melde(`Die betriebliche Nutzung ist mit ${p} % kleiner als der beim Kauf zugeordnete Teil von ${kaufProzent} %. Die Folgen für die Umsatzsteuer werden nicht unterstützt.`);
      if (p > kaufProzent) hinweise.push(`„${b.id}“ wird jetzt mehr betrieblich genutzt als beim Kauf. Für den damals nicht zugeordneten Teil rechnet das Programm keine Vorsteuer nach.`);
      continue;
    }
    if (b.gruppe === "immateriell") melde("Bei Software ist die Zuordnung „ganz“ nicht unterstützt. Online gekaufte Software ist eine Dienstleistung, dort zählt nur der betriebliche Teil („anteilig“).");
    if (b.steuerfall !== "inland-19") melde("Die Zuordnung „ganz“ wird nur für Geräte mit 19 % Umsatzsteuer unterstützt.");
    pruefeVerteilung(b, ust.wert("wertabgabeVerteilungAb"), ust.wert("wertabgabeJahre"), melde, hinweise);
  }
}

/** Zuordnung in der Einkommensteuer, nur für Jahre mit EÜR. */
function pruefeEinkommensteuer(b: Anlage, g: GemischtesGeraet, jahr: number, neu: boolean, melde: (text: string) => void, hinweise: string[]): void {
  const euer = ladeWissen("euer", jahr);
  const mindestens = euer.wert("betriebsvermoegenWahl");
  const pflicht = euer.wert("betriebsvermoegenPflicht");
  const p = g.betrieblichProzent;
  // Sinkt die Nutzung später unter 10 %, bleibt das Gerät im Betriebsvermögen (H 4.2 Abs. 1 EStH, Nutzungsänderung).
  if (g.einkommensteuer === "betrieb" && p < mindestens && neu) melde(`Bei weniger als ${mindestens} % betrieblicher Nutzung bleibt das Gerät in der Einkommensteuer privat („einkommensteuer“: „privat“).`);
  if (g.einkommensteuer === "privat" && p > pflicht) {
    melde(`Bei mehr als ${pflicht} % betrieblicher Nutzung gehört das Gerät ganz zum Betrieb („einkommensteuer“: „betrieb“).${neu ? "" : " War es bisher privat, ist das eine Einlage. Sie wird nicht unterstützt."}`);
  }
  if (g.einkommensteuer === "betrieb" && p <= pflicht && neu) {
    hinweise.push(`„${b.id}“: Bei ${p} % betrieblicher Nutzung ist die Zuordnung zum Betrieb freiwillig. Halte sie zeitnah schriftlich fest, z. B. im Anlageverzeichnis.`);
  }
  if (g.einkommensteuer === "privat" && b.abschreibung === "gwg") melde("Der Sofortabzug als „gwg“ gilt nur für Geräte, die zum Betrieb gehören. Bei „einkommensteuer“: „privat“ bitte „linear“ oder bei Computern „digital-1-jahr“ verwenden.");
}

function pruefeVerteilung(b: Anlage, ab: Cent, laengstens: number, melde: (text: string) => void, hinweise: string[]): void {
  const jahre = b.gemischteNutzung?.verteilungJahre ?? null;
  if (b.netto < ab) {
    if (jahre !== null) melde(`„verteilungJahre“ gibt es erst ab ${alsText(ab)} ohne Umsatzsteuer.`);
    hinweise.push(`„${b.id}“ kostet weniger als ${alsText(ab)} ohne Umsatzsteuer. Die Privatnutzung wird deshalb ganz im Monat des Kaufs versteuert. Der genaue Zeitpunkt ist amtlich nicht ausdrücklich geregelt.`);
    return;
  }
  // Der Zeitraum folgt der betriebsgewöhnlichen Nutzungsdauer (UStAE 15a.3 Abs. 1 Satz 5). Der Sofortabzug als GWG ändert sie nicht.
  if (b.abschreibung === "gwg" && b.nutzungsdauerJahre === null) {
    melde("„nutzungsdauerJahre“ fehlt: Der Sofortabzug als „gwg“ ändert die Nutzungsdauer nicht, und über sie wird die Privatnutzung versteuert. Bei Handys steht sie in der amtlichen AfA-Tabelle AV unter Nr. 6.13.2.2.");
    return;
  }
  const abgeleitet = b.nutzungsdauerJahre === null ? null : Math.min(b.nutzungsdauerJahre, laengstens);
  if (jahre === null) melde(`„verteilungJahre“ fehlt: Über wie viele Jahre wird die Privatnutzung versteuert? ${abgeleitet === null ? `Höchstens ${laengstens}, bei kürzerer Nutzungsdauer entsprechend weniger.` : `Hier ${abgeleitet}.`}`);
  else if (abgeleitet !== null && jahre !== abgeleitet) melde(`„verteilungJahre“ muss ${abgeleitet} sein: die Nutzungsdauer, höchstens ${laengstens} Jahre.`);
  else if (b.abschreibung === "gwg" && jahre === 1) {
    hinweise.push(`„${b.id}“: Eine Nutzungsdauer von einem Jahr kommt nur bei Computern in Frage, nie bei Handys. Ob sich die Privatnutzung dann über ein Jahr oder länger verteilt, ist amtlich nicht ausdrücklich geregelt.`);
  } else if (b.abschreibung === "digital-1-jahr") {
    hinweise.push(`„${b.id}“: Ob sich die Privatnutzung bei einjähriger Abschreibung über ein Jahr oder länger verteilt, ist amtlich nicht ausdrücklich geregelt. Gerechnet wird mit ${jahre} ${jahre === 1 ? "Jahr" : "Jahren"}.`);
  }
}

export const summeWertabgaben = (w: readonly Wertabgabe[]): Cent => summe(w.map((x) => x.betrag));
