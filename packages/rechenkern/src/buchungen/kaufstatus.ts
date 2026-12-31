import { type Tag, jahrVon, monatsende, monatVon, plusTage, tag, tagAlsText } from "../gemeinsam/datum.ts";
import { type Cent, alsText, prozent } from "../gemeinsam/geld.ts";
import { ladeWissen, unterstuetzteJahre } from "../gemeinsam/wissen.ts";
import { AUSGABE_FAELLE, type Anlage, type Ausgabe, type Buchhaltung, type Buchung, type Firma } from "./format.ts";

const istKlein = (firma: Firma): boolean => firma.umsatzsteuer === "kleinunternehmer";

/** Beim EU-Erwerb gibt es keinen Abzug aus Vorauszahlungen (§ 15 Abs. 1 Satz 1 Nr. 3 UStG). */
export const vorausbezahlt = (b: Ausgabe | Anlage): boolean =>
  !b.korrektur && b.zahlungsdatum !== null && b.zahlungsdatum < b.leistungsdatum && !b.steuerfall.startsWith("eu-erwerb");

/** Der Stand beim Kauf zählt am Tag der Lieferung, bei Vorauszahlung am Tag der Zahlung (UStAE 15.1 Abs. 5 und 6, 15.3 Abs. 2). */
export const kauftag = (b: Ausgabe | Anlage): Tag => (b.zahlungsdatum !== null && vorausbezahlt(b) ? b.zahlungsdatum : b.leistungsdatum);

/**
 * Inlandskauf mit Vorauszahlung: der Tag, an dem Vorsteuer daraus frühestens abziehbar war. Vor der Leistung braucht es Zahlung und
 * Rechnung (UStAE 15.3 Abs. 1). Fehlt bis dahin die Rechnung, entscheidet die Leistung, egal wann die Rechnung kommt (UStAE 15.1 Abs. 5 und 6).
 */
export function abzugstag(b: Ausgabe | Anlage): Tag | null {
  if (b.zahlungsdatum === null || !vorausbezahlt(b) || !b.steuerfall.startsWith("inland")) return null;
  if (b.rechnungsdatum >= b.leistungsdatum) return b.leistungsdatum;
  return b.rechnungsdatum > b.zahlungsdatum ? b.rechnungsdatum : b.zahlungsdatum;
}

/** War die Firma an diesem Tag Kleinunternehmer? null: nicht bekannt. Vor dem letzten Wechsel ist nur das Jahr bis dahin sicher. */
export function kleinAm(firma: Firma, datum: Tag, jahr: number): boolean | null {
  const seit = firma.umsatzsteuerSeit;
  if (jahrVon(datum) >= jahr || seit === "immer" || (seit !== null && datum >= seit)) return istKlein(firma);
  return seit !== null && jahrVon(datum) === jahrVon(plusTage(seit, -1)) ? !istKlein(firma) : null;
}

/** Ist aus diesem Kauf wie bei einem Kleinunternehmer keine Vorsteuer abziehbar? null: nicht bekannt */
function gekauftAlsKlein(firma: Firma, b: Ausgabe | Anlage, jahr: number): boolean | null {
  if (b.korrektur) return b.kaufAlsKleinunternehmer ?? (firma.umsatzsteuerSeit === "immer" ? istKlein(firma) : null);
  // Aus der Zahlung allein ist nichts abziehbar (§ 15 Abs. 1 Satz 1 Nr. 1 Satz 3 UStG).
  const tagDesAbzugs = abzugstag(b);
  if (tagDesAbzugs !== null && kleinAm(firma, tagDesAbzugs, jahr)) return true;
  return b.kaufAlsKleinunternehmer ?? kleinAm(firma, kauftag(b), jahr);
}

/** Trägt aus „umsatzsteuerSeit“ den Stand früherer Tage nach. Was die Angaben nicht hergeben, bleibt null. */
export function ergaenzeStand(firma: Firma, buchungen: readonly Buchung[], jahr: number, fehler: string[]): Buchung[] {
  const pruefe = (b: Buchung, feld: string, angabe: boolean | null, stand: boolean | null): void => {
    if (angabe !== null && stand !== null && angabe !== stand) fehler.push(`Buchung „${b.id}“: „${feld}“ passt nicht zu „umsatzsteuerSeit“ der Firma. Danach warst du damals ${stand ? "" : "kein "}Kleinunternehmer.`);
  };
  const beiZahlung = (b: Buchung, z: { zahlungsdatum: Tag | null; zahlungAlsKleinunternehmer: boolean | null }): boolean | null => {
    if (z.zahlungsdatum === null || jahrVon(z.zahlungsdatum) >= jahr) return z.zahlungAlsKleinunternehmer;
    const stand = kleinAm(firma, z.zahlungsdatum, jahr);
    pruefe(b, "zahlungAlsKleinunternehmer", z.zahlungAlsKleinunternehmer, stand);
    return z.zahlungAlsKleinunternehmer ?? stand;
  };
  return buchungen.map((b) => {
    if (b.art === "einnahme") return { ...b, zahlungAlsKleinunternehmer: beiZahlung(b, b) };
    if (b.art !== "ausgabe" && b.art !== "anlage") return b;
    if (!b.korrektur && jahrVon(kauftag(b)) >= jahr) {
      if (b.kaufAlsKleinunternehmer !== null && b.kaufAlsKleinunternehmer !== istKlein(firma)) fehler.push(`Buchung „${b.id}“: „kaufAlsKleinunternehmer“ passt nicht zur Firma. Bei einem Kauf in ${jahrVon(kauftag(b))} gilt „umsatzsteuer“ der Firma. Ein Wechsel während des Jahres wird nicht unterstützt.`);
    } else pruefe(b, "kaufAlsKleinunternehmer", b.kaufAlsKleinunternehmer, b.korrektur ? (firma.umsatzsteuerSeit === "immer" ? istKlein(firma) : null) : kleinAm(firma, kauftag(b), jahr));
    const kaufAlsKleinunternehmer = b.korrektur || jahrVon(kauftag(b)) < jahr ? gekauftAlsKlein(firma, b, jahr) : b.kaufAlsKleinunternehmer;
    if (b.art === "ausgabe") return { ...b, kaufAlsKleinunternehmer };
    return { ...b, kaufAlsKleinunternehmer, abgang: b.abgang?.art === "verkauf" ? { ...b.abgang, zahlungAlsKleinunternehmer: beiZahlung(b, b.abgang) } : b.abgang };
  });
}

/** War die Firma beim Kauf Kleinunternehmer? Ohne Angabe gilt der Stand des Jahres der Datei. */
export const kleinBeimKauf = (firma: Firma, b: Ausgabe | Anlage): boolean => b.kaufAlsKleinunternehmer ?? istKlein(firma);

/** Umsatzsteuer auf den Kauf, auch wenn der Käufer sie nach § 13b oder als EU-Erwerb selbst schuldet. */
export const kaufsteuer = (b: Ausgabe | Anlage): Cent => b.steuer || prozent(b.netto, AUSGABE_FAELLE[b.steuerfall]);

/** Letzter Tag eines Zeitraums ab dem Kauf. Ab dem 17. beginnt er erst im Folgemonat (§ 45 UStDV). */
export function zeitraumende(b: Anlage, jahre: number): Tag {
  const start = Number(b.leistungsdatum.slice(8)) <= 16 ? 0 : 1;
  return monatsende(tag(jahrVon(b.leistungsdatum), monatVon(b.leistungsdatum), 1), start + jahre * 12 - 1);
}

/** Der Berichtigungszeitraum folgt der Nutzungsdauer (§ 15a Abs. 1 und 5 UStG). */
const berichtigungsjahre = (b: Anlage, hoechstens: number): number => (b.abschreibung === "linear" ? Math.min(b.nutzungsdauerJahre ?? hoechstens, hoechstens) : hoechstens);

/**
 * Betrifft der Abgang im letzten Jahr des Zeitraums so wenige Monate, dass nichts zu berichtigen ist (§ 44 Abs. 2 UStDV)?
 * Der Monat des Abgangs zählt vorsichtshalber mit.
 */
function geringfuegig(steuer: Cent, datum: Tag, ende: Tag, jahre: number, jahr: number): boolean {
  if (jahrVon(datum) !== jahrVon(ende)) return false;
  const wissen = ladeWissen("umsatzsteuer", jahr);
  const geaendert = monatVon(ende) - monatVon(datum) + 1;
  return geaendert * 100 < wissen.wert("berichtigungProzentpunkte") * monatVon(ende) && steuer * geaendert <= wissen.wert("berichtigungAb") * jahre * 12;
}

/**
 * Muss die Vorsteuer aus dem Kauf wegen des Abgangs berichtigt werden (§ 15a UStG)?
 * unklar: Bei einjähriger Nutzungsdauer ist nicht geregelt, ob der Zeitraum ein oder fünf Jahre lang ist.
 */
export function berichtigung(b: Anlage, steuer: Cent, datum: Tag, jahr: number, wechsel: boolean): "nein" | "ja" | "unklar" {
  const wissen = ladeWissen("umsatzsteuer", jahr);
  const jahre = berichtigungsjahre(b, wissen.wert("wertabgabeJahre"));
  const ende = zeitraumende(b, jahre);
  if (steuer <= wissen.wert("berichtigungAb") || datum > ende) return "nein";
  // Nach einem Wechsel ist das ganze Jahr geändert, nicht nur die Zeit ab dem Abgang.
  if (!wechsel && geringfuegig(steuer, datum, ende, jahre, jahr)) return "nein";
  return b.abschreibung === "digital-1-jahr" && datum > zeitraumende(b, 1) ? "unklar" : "ja";
}

/** Der Zeitraum beginnt mit der ersten Nutzung (UStAE 15a.3 Abs. 1). Die Datei kennt nur den Kauf. */
export function vielleichtSpaeterGenutzt(b: Anlage, steuer: Cent, datum: Tag, jahr: number): boolean {
  const wissen = ladeWissen("umsatzsteuer", jahr);
  const ende = zeitraumende(b, berichtigungsjahre(b, wissen.wert("wertabgabeJahre")));
  return steuer > wissen.wert("berichtigungAb") && datum > ende && datum <= monatsende(ende, 12);
}

/** Vorsteuer, die ein Wechsel zwischen Kleinunternehmer und Regelbesteuerung betrifft. Ohne Wechsel 0. */
export function vorsteuerAusWechsel(firma: Firma, b: Anlage): Cent {
  if (kleinBeimKauf(firma, b) === istKlein(firma)) return 0;
  if (kleinBeimKauf(firma, b)) return kaufsteuer(b);
  if (!b.vorsteuerabzug || b.gemischteNutzung?.umsatzsteuer === "keine") return 0;
  return prozent(kaufsteuer(b), b.gemischteNutzung?.umsatzsteuerProzent ?? 100);
}

/** Kann im Jahr ein Teil der Vorsteuer aus einem Kauf vor dem Wechsel zu berichtigen sein? */
const imBerichtigungszeitraum = (b: Anlage, steuer: Cent, jahr: number): boolean => {
  const wissen = ladeWissen("umsatzsteuer", jahr);
  return steuer > wissen.wert("berichtigungAb") && tag(jahr, 1, 1) <= zeitraumende(b, berichtigungsjahre(b, wissen.wert("wertabgabeJahre")));
};

/** Wohin die Berichtigung eines Jahres gehört: über der Grenze schon in die Voranmeldung (Umkehrschluss aus § 44 Abs. 3 Satz 1 UStDV). */
function meldungFuerBerichtigung(b: Anlage, steuer: Cent, jahr: number): string {
  const wissen = ladeWissen("umsatzsteuer", jahr);
  const grenze = wissen.wert("berichtigungInVoranmeldungAb");
  const jahre = berichtigungsjahre(b, wissen.wert("wertabgabeJahre"));
  const ende = zeitraumende(b, jahre);
  const monate = Math.min(12, (jahrVon(ende) - jahr) * 12 + monatVon(ende));
  return steuer * monate > grenze * jahre * 12
    ? `Hier können es ${jahr} mehr als ${alsText(grenze)} sein. Dann gehört das schon in die Voranmeldung, nicht erst in die Umsatzsteuererklärung (§ 44 Abs. 3 UStDV).`
    : `Das gehört in die Umsatzsteuererklärung für ${jahr}.`;
}

/** Fehlt die Angabe zum Stand beim Kauf, obwohl sie etwas ändern kann? */
export const ohneAngabe = (b: Anlage, jahr: number): boolean =>
  b.kaufAlsKleinunternehmer === null && jahrVon(kauftag(b)) < jahr && kaufsteuer(b) > 0 && b.vorsteuerabzug && !b.gemischteNutzung;

/** Eine Antwort bei der Firma klärt alle Fragen zum Stand. Ist sie schon da, reicht sie hier nicht. */
export const einmalAntworten = (firma: Firma): string =>
  firma.umsatzsteuerSeit === null ? "Trag bei „firma“ einmal „umsatzsteuerSeit“ ein: „immer“, wenn du nie zwischen Kleinunternehmer und normaler Besteuerung gewechselt hast, egal wann du angefangen hast. Sonst den ersten Tag der heutigen Besteuerung, z. B. „2026-01-01“." : "";

export const frage = (firma: Firma, b: Anlage): string => `Warst du beim Kauf am ${tagAlsText(kauftag(b))} Kleinunternehmer? ${firma.umsatzsteuerSeit === null ? `${einmalAntworten(firma)} Reicht das nicht, trag „kaufAlsKleinunternehmer“ ein: ` : ""}true, wenn ja. false, wenn du damals Vorsteuer abziehen durftest.`;

/** Zählen Kosten oder Vorsteuer des Kaufs in diesem Jahr für die EÜR? */
function zaehltInEuer(b: Anlage, jahr: number): boolean {
  const abgeschrieben = b.abschreibung !== "linear" || monatsende(b.leistungsdatum, (b.nutzungsdauerJahre ?? 0) * 12 - 1) < tag(jahr, 1, 1);
  const weg = b.abgang !== null && jahrVon(b.abgang.datum) < jahr;
  return (!abgeschrieben && !weg) || jahrVon(b.leistungsdatum) === jahr || (b.zahlungsdatum !== null && jahrVon(b.zahlungsdatum) === jahr);
}

/** Was in der EÜR fehlt, wenn ein Gut abgeht und der Stand beim Kauf offen ist. Die Umsatzsteuer hängt davon nicht immer ab. */
export function fehlenderKaufstatus({ jahr, firma, buchungen }: Buchhaltung): string[] {
  return buchungen.flatMap((b) => (b.art === "anlage" && ohneAngabe(b, jahr) && b.abgang && jahrVon(b.abgang.datum) === jahr && zaehltInEuer(b, jahr)
    ? [`Buchung „${b.id}“: „kaufAlsKleinunternehmer“ fehlt: ${frage(firma, b)} Davon hängt der Restbuchwert in der EÜR ab.`] : []));
}

/** Vorsteuer, die nach einem Wechsel in diesem Jahr zu berichtigen sein kann (§ 15a Abs. 1 UStG). 0, wenn nicht. */
export function berichtigungNachWechsel(firma: Firma, b: Anlage, jahr: number): { steuer: Cent; noetig: "nein" | "ja" | "unklar" } {
  const steuer = vorsteuerAusWechsel(firma, b);
  const weg = b.abgang !== null && b.abgang.datum < `${jahr}`;
  return { steuer, noetig: steuer === 0 || weg ? "nein" : berichtigung(b, steuer, tag(jahr, 1, 1), jahr, true) };
}

/**
 * Fragt nach dem Stand beim Kauf, wenn die Umsatzsteuer eines Abgangs davon abhängt. Hängt nur die EÜR davon ab, bricht erst sie ab.
 * Sonst sagt ein Hinweis, womit gerechnet ist.
 */
export function pruefeKaufstatus(firma: Firma, anlagen: readonly Anlage[], jahr: number, fehler: string[], hinweise: string[]): void {
  const mitEuer = unterstuetzteJahre("euer").includes(jahr) && firma.rechtsform !== "ug" && firma.rechtsform !== "gmbh";
  const klein = istKlein(firma);
  const angenommen: string[] = [];

  for (const b of anlagen) {
    const melde = (text: string): void => { fehler.push(`Buchung „${b.id}“: ${text}`); };
    if (jahrVon(kauftag(b)) >= jahr) continue;
    if (!klein && kleinBeimKauf(firma, b) && /^(13b|eu-erwerb)/.test(b.steuerfall)) {
      melde("Anlagegüter mit § 13b-Steuer oder aus dem EU-Ausland, die du als Kleinunternehmer gekauft hast, werden nicht unterstützt. Die selbst berechnete Steuer würde in den Anschaffungskosten fehlen.");
      continue;
    }
    if (ohneAngabe(b, jahr)) {
      const steuer = kaufsteuer(b);
      const a = b.abgang && jahrVon(b.abgang.datum) === jahr ? b.abgang : null;
      // Kommt die Rechnung erst dieses Jahr, zählt auch die Vorsteuer erst jetzt. Es bleibt beim Stand am Tag der Lieferung (UStAE 15.1 Abs. 5 und 6).
      const vorsteuerJetzt = jahrVon(b.rechnungsdatum) === jahr;
      const umsatzsteuer = vorsteuerJetzt || (a?.art === "entnahme" && !klein)
        || ((a?.art === "entnahme" || a?.art === "verkauf") && berichtigung(b, steuer, a.datum, jahr, true) !== "nein");
      const [fehltInEuer] = mitEuer ? fehlenderKaufstatus({ jahr, firma, buchungen: [b] }) : [];
      const nochDa = !b.abgang || jahrVon(b.abgang.datum) >= jahr;
      if (a && umsatzsteuer) melde(`„kaufAlsKleinunternehmer“ fehlt: ${frage(firma, b)} Davon hängen Restbuchwert und Umsatzsteuer ab.`);
      else if (fehltInEuer) hinweise.push(`${fehltInEuer} Ohne die Angabe gibt es keine EÜR. Die Voranmeldung stimmt auch so.`);
      // Zählt die Vorsteuer erst jetzt, fragt umsatzsteuer/wechsel.ts.
      else if (!vorsteuerJetzt && ((mitEuer && zaehltInEuer(b, jahr)) || (nochDa && ((mitEuer && b.abschreibung === "linear") || imBerichtigungszeitraum(b, steuer, jahr))))) angenommen.push(b.id);
      continue;
    }
    const betroffen = vorsteuerAusWechsel(firma, b);
    if (imBerichtigungszeitraum(b, betroffen, jahr) && (b.abgang?.datum ?? `${jahr}`) >= `${jahr}`) {
      hinweise.push(`${klein
        ? `„${b.id}“: Du bist jetzt Kleinunternehmer, konntest beim Kauf aber ${alsText(betroffen)} Vorsteuer abziehen. Für jedes Jahr als Kleinunternehmer kann ein Teil an das Finanzamt zurückgehen (§ 15a Abs. 1 UStG).`
        : `„${b.id}“: Du hast als Kleinunternehmer gekauft und ${alsText(betroffen)} Umsatzsteuer nicht abgezogen. Für jedes Jahr mit normaler Besteuerung kann ein Teil nachträglich abziehbar sein (§ 15a Abs. 1 UStG).`} ${meldungFuerBerichtigung(b, betroffen, jahr)} Das Programm rechnet es nicht.`);
    }
  }

  if (angenommen.length > 0) {
    hinweise.push(`Kauf in früheren Jahren: ${angenommen.map((id) => `„${id}“`).join(", ")} ${angenommen.length === 1 ? "ist" : "sind"} so gerechnet, als ${klein ? "warst du beim Kauf schon Kleinunternehmer" : "durftest du beim Kauf Vorsteuer abziehen"}. ${klein ? "Hast du damals Vorsteuer abgezogen, trag „kaufAlsKleinunternehmer“: false ein." : "Warst du damals Kleinunternehmer, trag „kaufAlsKleinunternehmer“: true ein."} Sonst stimmen Kosten, Abschreibung und Vorsteuer nicht.`);
  }
}
