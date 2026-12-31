import type { Anlage, Ausgabe, Buchhaltung } from "../buchungen/format.ts";
import { abziehbareVorsteuer } from "../buchungen/gemischt.ts";
import { kauftag, kaufsteuer, kleinAm, kleinBeimKauf, vorausbezahlt } from "../buchungen/kaufstatus.ts";
import { offeneVorauszahlungen } from "../buchungen/vorauszahlung.ts";
import { type Tag, jahrVon, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { vorgaengeAusBuchungen } from "./vorgaenge.ts";
import type { Zeitraum } from "./zeitraum.ts";

/*
 * Käufe rund um einen Wechsel zwischen Kleinunternehmer und normaler Besteuerung. Für die Vorsteuer zählt der Tag der Leistung, nicht
 * der Rechnung (UStAE 15.1 Abs. 5 und 6). Bei Vorauszahlung zählt der Tag der Zahlung, der Rest läuft über § 15a UStG (UStAE 15.3 Abs. 2).
 */

type Eingang = Ausgabe | Anlage;
const AUS_KAUF: ReadonlySet<string> = new Set(["66", "61", "67", "89", "93"]);
const istErwerb = (b: Eingang): boolean => b.steuerfall.startsWith("eu-erwerb");
const liste = (kaeufe: readonly Eingang[]): string => kaeufe.map((b) => `„${b.id}“`).join(", ");

const eingaenge = ({ buchungen }: Buchhaltung): Eingang[] => buchungen.filter((b) => b.art === "ausgabe" || b.art === "anlage");
const alsNormalerKauf = <T extends Eingang>(b: T): T => ({ ...b, kaufAlsKleinunternehmer: false });
/** Vorsteuer, die aus dem Kauf ohne Kleinunternehmerregelung abziehbar gewesen wäre */
const vorsteuerOhneRegelung = (buchhaltung: Buchhaltung, b: Eingang): Cent => abziehbareVorsteuer(buchhaltung.firma, alsNormalerKauf(b), kaufsteuer(b));

/** Tage, an denen Vorsteuer oder Erwerbsteuer aus dem Kauf zu melden wäre, wenn die Firma damals normal besteuert war */
function meldetage(buchhaltung: Buchhaltung, b: Eingang): Tag[] {
  const kauf = b.art === "anlage" ? { ...alsNormalerKauf(b), abgang: null } : alsNormalerKauf(b);
  return vorgaengeAusBuchungen({ ...buchhaltung, buchungen: [kauf] }).filter((v) => AUS_KAUF.has(v.kennzahl)).flatMap((v) => [v.datum, v.oder ?? null]).filter((t) => t !== null);
}

/** Bei gemischt genutzten Geräten verrät schon die Zuordnung, ob Vorsteuer abziehbar war. */
const standUnbekannt = (b: Eingang, jahr: number): boolean =>
  b.kaufAlsKleinunternehmer === null && (b.korrektur || jahrVon(kauftag(b)) < jahr) && !(b.art === "anlage" && b.gemischteNutzung);

/** EU-Ware mit Rechnung aus einem früheren Jahr als die Lieferung: Die Erwerbsteuer entsteht mit der Rechnung (§ 13 Abs. 1 Nr. 6 UStG). */
const erwerbNachRechnung = ({ firma, jahr }: Buchhaltung, b: Eingang): boolean =>
  istErwerb(b) && !b.korrektur && firma.umsatzsteuer !== "kleinunternehmer" && jahrVon(b.leistungsdatum) === jahr && jahrVon(b.rechnungsdatum) < jahr;

/** Vorsteuer, die wegen Vorauszahlung vor und Leistung nach einem Wechsel nach § 15a UStG zu berichtigen ist. Sonst 0. */
function ausVorauszahlung(buchhaltung: Buchhaltung, b: Eingang): Cent {
  const { firma, jahr } = buchhaltung;
  if (b.art !== "ausgabe" || !vorausbezahlt(b) || jahrVon(b.leistungsdatum) !== jahr || jahrVon(kauftag(b)) >= jahr) return 0;
  return b.kaufAlsKleinunternehmer === null || kleinBeimKauf(firma, b) === (firma.umsatzsteuer === "kleinunternehmer") ? 0 : vorsteuerOhneRegelung(buchhaltung, b);
}

/** Vorsteuer aus einer Vorauszahlung im Vorjahr oder davor, bei der eine Berichtigung nur am unbekannten Stand hängt. Sonst 0. */
const berichtigungOffen = (buchhaltung: Buchhaltung, b: Eingang): Cent =>
  b.art === "ausgabe" && vorausbezahlt(b) && jahrVon(b.leistungsdatum) === buchhaltung.jahr && standUnbekannt(b, buchhaltung.jahr) ? vorsteuerOhneRegelung(buchhaltung, b) : 0;

/** Hier zählt nicht der Tag der Leistung, deshalb hilft „kaufAlsKleinunternehmer“ nicht. */
const frageNachRechnungstag = (b: Eingang): string =>
  `Die Rechnung für die Ware aus dem EU-Ausland kam schon am ${tagAlsText(b.rechnungsdatum)}. Warst du an dem Tag Kleinunternehmer? Trag bei „firma“ einmal „umsatzsteuerSeit“ ein: „immer“, wenn sich deine Besteuerung nie geändert hat, sonst den ersten Tag der heutigen, z. B. „2026-01-01“. Davon hängt ab, wo Erwerbsteuer und Vorsteuer zu melden sind.`;

function frage({ firma }: Buchhaltung, kaeufe: readonly Eingang[], wo: string): string {
  const jetzt = firma.umsatzsteuer === "kleinunternehmer" ? "die Kleinunternehmerregelung" : "die normale Besteuerung";
  const jeBuchung = "bei der Buchung „kaufAlsKleinunternehmer“ ein: true, wenn du damals Kleinunternehmer warst, sonst false. Es zählt der Tag der Leistung, bei Vorauszahlung der Tag der Zahlung, bei einer Gutschrift der ursprüngliche Kauf.";
  const wozu = `Davon hängt ${wo} die Vorsteuer aus diesen Käufen ab: ${liste(kaeufe)}.`;
  return firma.umsatzsteuerSeit === null
    ? `Seit wann gilt für dich ${jetzt}? ${wozu} Trag bei „firma“ einmal „umsatzsteuerSeit“ ein: „immer“, wenn es nie anders war, sonst den ersten Tag, z. B. „2026-01-01“. Reicht das nicht, trag ${jeBuchung}`
    : `Warst du damals Kleinunternehmer? ${wozu} Trag ${jeBuchung}`;
}

/** Bricht ab, wenn für den Zeitraum der Stand bei einem Kauf oder einer Zahlung fehlt oder ein Wechsel nicht zu rechnen ist. */
export function pruefeWechsel(buchhaltung: Buchhaltung, zeitraum: Pick<Zeitraum, "von" | "bis" | "bezeichnung">): void {
  const { firma, jahr } = buchhaltung;
  const drin = (t: Tag): boolean => t >= zeitraum.von && t <= zeitraum.bis;
  const grenze = ladeWissen("umsatzsteuer", jahr).wert("berichtigungInVoranmeldungAb");
  const meldungen = offeneVorauszahlungen(firma, buchhaltung.buchungen, jahr).filter((v) => drin(v.datum)).map((v) => v.text);
  const offen: Eingang[] = [];
  for (const b of eingaenge(buchhaltung)) {
    const melde = (text: string): void => { meldungen.push(`Buchung „${b.id}“: ${text}`); };
    if (erwerbNachRechnung(buchhaltung, b) && drin(b.leistungsdatum)) {
      const damals = kleinAm(firma, b.rechnungsdatum, jahr);
      if (damals === null) melde(frageNachRechnungstag(b));
      else if (damals) melde(`Die Rechnung kam am ${tagAlsText(b.rechnungsdatum)}, als du Kleinunternehmer warst, die Ware erst nach dem Wechsel. In welche Voranmeldung Erwerbsteuer und Vorsteuer dann gehören, ist nicht ausdrücklich geregelt. Das wird nicht unterstützt. Frag das Finanzamt.`);
    }
    const jetzt = meldetage(buchhaltung, b).some(drin);
    const zuBerichtigen = drin(b.leistungsdatum) && berichtigungOffen(buchhaltung, b) > grenze;
    if ((jetzt && standUnbekannt(b, jahr)) || zuBerichtigen) offen.push(b);
    else if (jetzt && istErwerb(b) && firma.umsatzsteuer !== "kleinunternehmer" && kleinBeimKauf(firma, b)) {
      melde("Die Ware aus dem EU-Ausland hast du als Kleinunternehmer gekauft. Ob dafür Erwerbsteuer anfällt, hängt von der Erwerbsschwelle ab (§ 1a Abs. 3 UStG). Das wird nicht unterstützt.");
    }
    const steuer = ausVorauszahlung(buchhaltung, b);
    if (steuer > grenze && drin(b.leistungsdatum)) melde(`Bezahlt vor und geliefert nach dem Wechsel der Besteuerung. Dafür sind ${alsText(steuer)} Vorsteuer zu berichtigen (§ 15a UStG, UStAE Abschnitt 15.3 Abs. 2), bei mehr als ${alsText(grenze)} schon in der Voranmeldung (§ 44 Abs. 3 UStDV). Das wird nicht unterstützt.`);
  }
  if (offen.length > 0) meldungen.push(frage(buchhaltung, offen, `in ${zeitraum.bezeichnung}`));
  if (meldungen.length > 0) throw new SteuernFehler(meldungen);
}

/** Womit gerechnet ist, solange der Stand fehlt, und wo nach einem Wechsel eine Berichtigung nach § 15a UStG möglich ist. */
export function wechselhinweise(buchhaltung: Buchhaltung): string[] {
  const { firma, jahr } = buchhaltung;
  const klein = firma.umsatzsteuer === "kleinunternehmer";
  const wissen = ladeWissen("umsatzsteuer", jahr);
  const grenze = wissen.wert("berichtigungAb");
  const inVoranmeldungAb = wissen.wert("berichtigungInVoranmeldungAb");
  const kaeufe = eingaenge(buchhaltung);
  const imJahr = (t: Tag | null): boolean => t !== null && jahrVon(t) === jahr;
  const hinweise: string[] = [];

  const zuMelden = (b: Eingang): boolean => standUnbekannt(b, jahr) && meldetage(buchhaltung, b).some(imJahr);
  const inKosten = (b: Eingang): boolean => b.art === "ausgabe" && b.steuer !== 0 && b.vorsteuerabzug && (imJahr(b.zahlungsdatum) || b.wiederkehrend !== null);
  const offen = kaeufe.filter((b) => zuMelden(b) || (standUnbekannt(b, jahr) && inKosten(b)) || berichtigungOffen(buchhaltung, b) > grenze);
  if (offen.length > 0) {
    hinweise.push(`${frage(buchhaltung, offen, `${jahr}`)} Bis dahin sind die Kosten so gerechnet, als warst du ${klein ? "schon damals" : "damals kein"} Kleinunternehmer.${offen.some((b) => zuMelden(b) || berichtigungOffen(buchhaltung, b) > inVoranmeldungAb) && firma.voranmeldung !== "befreit" ? " Die Voranmeldung für den betroffenen Zeitraum bricht ab." : ""}`);
  }

  for (const b of kaeufe) if (erwerbNachRechnung(buchhaltung, b) && kleinAm(firma, b.rechnungsdatum, jahr) === null) hinweise.push(`Buchung „${b.id}“: ${frageNachRechnungstag(b)}`);

  const wohin = `Bis ${alsText(inVoranmeldungAb)} gehört das in die Umsatzsteuererklärung, darüber schon in die Voranmeldung (§ 44 Abs. 3 UStDV). Das Programm rechnet es nicht.`;
  const groessere = kaeufe.filter((b) => b.art === "ausgabe" && !b.korrektur && b.kaufAlsKleinunternehmer !== null && vorsteuerOhneRegelung(buchhaltung, b) > grenze);
  const nachholen = klein ? [] : groessere.filter((b) => kleinBeimKauf(firma, b));
  if (nachholen.length > 0) hinweise.push(`Als Kleinunternehmer gekauft: ${liste(nachholen)}. Die Umsatzsteuer daraus ist nicht abgezogen. Nutzt du den Kauf erst nach dem Wechsel, kann sie nachträglich abziehbar sein (§ 15a UStG, UStAE Abschnitt 15.1 Abs. 5 und 15.3 Abs. 2). ${wohin}`);
  const zurueck = klein ? groessere.filter((b) => ausVorauszahlung(buchhaltung, b) > 0) : [];
  if (zurueck.length > 0) hinweise.push(`Bezahlt vor, geliefert nach dem Wechsel zum Kleinunternehmer: ${liste(zurueck)}. Die damals abgezogene Vorsteuer geht zurück (§ 15a UStG, UStAE Abschnitt 15.3 Abs. 2). ${wohin}`);
  const spaeter = kaeufe.filter((b) => b.art === "ausgabe" && vorausbezahlt(b) && imJahr(b.zahlungsdatum) && jahrVon(b.leistungsdatum) > jahr && vorsteuerOhneRegelung(buchhaltung, b) > grenze);
  if (spaeter.length > 0) hinweise.push(`${jahr} bezahlt, aber erst später geliefert: ${liste(spaeter)}. ${klein ? "Bist du dann kein Kleinunternehmer mehr, kann die Vorsteuer nachträglich abziehbar sein" : "Bist du dann Kleinunternehmer, geht die Vorsteuer zurück"} (§ 15a UStG, UStAE Abschnitt 15.3 Abs. 2). Trag die Buchung bei einem Wechsel auch in die nächste Datei ein.`);
  return hinweise;
}
