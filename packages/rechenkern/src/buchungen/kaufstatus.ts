import { type Tag, frueherer, jahrVon, monatsende, monatVon, tag, tagAlsText } from "../gemeinsam/datum.ts";
import { type Cent, alsText, prozent } from "../gemeinsam/geld.ts";
import { ladeWissen, unterstuetzteJahre } from "../gemeinsam/wissen.ts";
import { AUSGABE_FAELLE, type Anlage, type Firma } from "./format.ts";

const istKlein = (firma: Firma): boolean => firma.umsatzsteuer === "kleinunternehmer";

/** Der Stand beim Kauf zählt am Tag der Lieferung, bei Vorauszahlung am Tag der Zahlung (UStAE 15.1 Abs. 5 und 6, 15.3 Abs. 2). */
const kauftag = (b: Anlage): Tag => (b.zahlungsdatum ? frueherer(b.leistungsdatum, b.zahlungsdatum) : b.leistungsdatum);

/** War die Firma beim Kauf Kleinunternehmer? Ohne Angabe gilt der Stand des Jahres der Datei. */
export const kleinBeimKauf = (firma: Firma, b: Anlage): boolean => b.kaufAlsKleinunternehmer ?? istKlein(firma);

/** Umsatzsteuer auf den Kauf, auch wenn der Käufer sie nach § 13b oder als EU-Erwerb selbst schuldet. */
export const kaufsteuer = (b: Anlage): Cent => b.steuer || prozent(b.netto, AUSGABE_FAELLE[b.steuerfall]);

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

/**
 * Fragt nach dem Stand beim Kauf, wenn das Ergebnis davon abhängt. Bei einem Abgang ist die Angabe Pflicht, weil sie über
 * Restbuchwert, Umsatzsteuer und Berichtigung entscheidet. Sonst sagt ein Hinweis, womit gerechnet ist.
 */
export function pruefeKaufstatus(firma: Firma, anlagen: readonly Anlage[], jahr: number, fehler: string[], hinweise: string[]): void {
  const wissen = ladeWissen("umsatzsteuer", jahr);
  const mitEuer = unterstuetzteJahre("euer").includes(jahr);
  const klein = istKlein(firma);
  const angenommen: string[] = [];

  for (const b of anlagen) {
    const melde = (text: string): void => { fehler.push(`Buchung „${b.id}“: ${text}`); };
    if (jahrVon(kauftag(b)) >= jahr) {
      if (b.kaufAlsKleinunternehmer !== null && b.kaufAlsKleinunternehmer !== klein) melde(`„kaufAlsKleinunternehmer“ passt nicht zur Firma. Bei einem Kauf in ${jahrVon(kauftag(b))} gilt „umsatzsteuer“ der Firma. Ein Wechsel während des Jahres wird nicht unterstützt.`);
      continue;
    }
    if (!klein && kleinBeimKauf(firma, b) && /^(13b|eu-erwerb)/.test(b.steuerfall)) {
      melde("Anlagegüter mit § 13b-Steuer oder aus dem EU-Ausland, die du als Kleinunternehmer gekauft hast, werden nicht unterstützt. Die selbst berechnete Steuer würde in den Anschaffungskosten fehlen.");
      continue;
    }
    const steuer = kaufsteuer(b);
    if (b.kaufAlsKleinunternehmer === null && steuer > 0 && b.vorsteuerabzug && !b.gemischteNutzung) {
      const a = b.abgang && jahrVon(b.abgang.datum) === jahr ? b.abgang : null;
      const abgeschrieben = b.abschreibung !== "linear" || monatsende(b.leistungsdatum, (b.nutzungsdauerJahre ?? 0) * 12 - 1) < tag(jahr, 1, 1);
      const wert = mitEuer && !abgeschrieben;
      const umsatzsteuer = a?.art === "entnahme" ? !klein || berichtigung(b, steuer, a.datum, jahr, true) !== "nein"
        : a?.art === "verkauf" && berichtigung(b, steuer, a.datum, jahr, true) !== "nein";
      if (a && (wert || umsatzsteuer)) {
        melde(`„kaufAlsKleinunternehmer“ fehlt: Warst du beim Kauf am ${tagAlsText(kauftag(b))} Kleinunternehmer? true, wenn ja. false, wenn du damals Vorsteuer abziehen durftest. Davon hängen Restbuchwert und Umsatzsteuer ab.`);
      } else if (mitEuer && b.abschreibung === "linear" && !(b.abgang && jahrVon(b.abgang.datum) < jahr)) angenommen.push(b.id);
      continue;
    }
    const betroffen = vorsteuerAusWechsel(firma, b);
    if (betroffen > wissen.wert("berichtigungAb") && tag(jahr, 1, 1) <= zeitraumende(b, berichtigungsjahre(b, wissen.wert("wertabgabeJahre"))) && (b.abgang?.datum ?? `${jahr}`) >= `${jahr}`) {
      hinweise.push(klein
        ? `„${b.id}“: Du bist jetzt Kleinunternehmer, konntest beim Kauf aber ${alsText(betroffen)} Vorsteuer abziehen. Für jedes Jahr als Kleinunternehmer kann ein Teil an das Finanzamt zurückgehen (§ 15a Abs. 1 UStG). Das gehört in die Umsatzsteuererklärung für ${jahr}. Das Programm rechnet es nicht.`
        : `„${b.id}“: Du hast als Kleinunternehmer gekauft und ${alsText(betroffen)} Umsatzsteuer nicht abgezogen. Für jedes Jahr mit normaler Besteuerung kann ein Teil nachträglich abziehbar sein (§ 15a Abs. 1 UStG). Das gehört in die Umsatzsteuererklärung für ${jahr}. Das Programm rechnet es nicht.`);
    }
  }

  if (angenommen.length > 0) {
    hinweise.push(`Kauf in früheren Jahren: ${angenommen.map((id) => `„${id}“`).join(", ")} ${angenommen.length === 1 ? "ist" : "sind"} so gerechnet, als ${klein ? "warst du beim Kauf schon Kleinunternehmer" : "durftest du beim Kauf Vorsteuer abziehen"}. ${klein ? "Hast du damals Vorsteuer abgezogen, trag „kaufAlsKleinunternehmer“: false ein." : "Warst du damals Kleinunternehmer, trag „kaufAlsKleinunternehmer“: true ein."} Sonst stimmen Kosten und Abschreibung nicht.`);
  }
}
