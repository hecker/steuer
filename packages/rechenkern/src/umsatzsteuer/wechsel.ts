import type { Anlage, Ausgabe, Buchhaltung, Firma } from "../buchungen/format.ts";
import { abziehbareVorsteuer } from "../buchungen/gemischt.ts";
import { abzugstag, einmalAntworten, kauftag, kaufsteuer, kleinAm, kleinBeimKauf, vorausbezahlt } from "../buchungen/kaufstatus.ts";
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
 * Kam die Rechnung erst später, zählt auch dieser Tag oder der Tag der Leistung, siehe „abzugstag“.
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
const frageNachRechnungstag = (firma: Firma, b: Eingang): string =>
  `Die Rechnung für die Ware aus dem EU-Ausland kam schon am ${tagAlsText(b.rechnungsdatum)}. Warst du an dem Tag Kleinunternehmer? ${einmalAntworten(firma)} Davon hängt ab, wo Erwerbsteuer und Vorsteuer zu melden sind.`;

/** Vorausbezahlt, und zwischen Zahlung und Abzug kann sich die Besteuerung noch einmal geändert haben. „kaufAlsKleinunternehmer“ sagt nur etwas über die Zahlung. */
function zwischenZahlungUndAbzug(buchhaltung: Buchhaltung, b: Eingang): { wann: Tag; text: string } | null {
  const { firma, jahr } = buchhaltung;
  const entscheidet = abzugstag(b);
  if (entscheidet === null || b.kaufAlsKleinunternehmer === null || jahrVon(entscheidet) >= jahr || jahrVon(entscheidet) === jahrVon(kauftag(b))) return null;
  const klein = firma.umsatzsteuer === "kleinunternehmer";
  const nachLeistung = entscheidet === b.leistungsdatum;
  const wann = nachLeistung ? b.rechnungsdatum : b.leistungsdatum;
  const steuer = vorsteuerOhneRegelung(buchhaltung, b);
  if (jahrVon(wann) !== jahr || steuer === 0) return null;
  // Kam die Rechnung vor der Leistung, geht es nur noch um die Berichtigung nach § 15a UStG.
  if (!nachLeistung && (b.art !== "ausgabe" || steuer <= ladeWissen("umsatzsteuer", jahr).wert("berichtigungAb"))) return null;
  // Als Kleinunternehmer bezahlt: Heute ist nichts abziehbar. Offen ist nur, was bei normaler Besteuerung zwischendurch galt.
  if (b.kaufAlsKleinunternehmer && !(klein && nachLeistung)) return null;
  const damals = kleinAm(firma, entscheidet, jahr);
  if (damals === true || (damals === false && !b.kaufAlsKleinunternehmer)) return null;
  const tage = `Bezahlt am ${tagAlsText(kauftag(b))}, Rechnung vom ${tagAlsText(b.rechnungsdatum)}, Leistung am ${tagAlsText(b.leistungsdatum)}.`;
  if (damals === false) return { wann, text: `${tage} Bezahlt hast du als Kleinunternehmer, bei der Leistung warst du normal besteuert, und bei der Rechnung warst du wieder Kleinunternehmer. Ob die Vorsteuer daraus noch abziehbar ist, ist nicht eindeutig geregelt (UStAE Abschnitt 15.1 Abs. 5 und 15.3 Abs. 2). Das wird nicht unterstützt. Frag das Finanzamt.` };
  return { wann, text: `${tage} Für die Vorsteuer zählt hier auch der ${tagAlsText(entscheidet)}, denn aus der Zahlung allein ist nichts abziehbar (UStAE Abschnitt 15.3 Abs. 1). Warst du an dem Tag Kleinunternehmer? ${einmalAntworten(firma) || "Aus „umsatzsteuerSeit“ geht das nicht hervor. Das wird nicht unterstützt. Frag das Finanzamt."}` };
}

function frage({ firma }: Buchhaltung, kaeufe: readonly Eingang[], wo: string): string {
  const jetzt = firma.umsatzsteuer === "kleinunternehmer" ? "die Kleinunternehmerregelung" : "die normale Besteuerung";
  const wozu = `Davon hängt ${wo} die Vorsteuer aus diesen Käufen ab: ${liste(kaeufe)}.`;
  if (firma.umsatzsteuerSeit === null) return `Seit wann gilt für dich ${jetzt}? ${wozu} ${einmalAntworten(firma)}`;
  // „Seit dem ersten Tag“ heißt bei Gründern „immer“. Ohne „gruendung“ sieht das Programm das nicht.
  return `Warst du damals Kleinunternehmer? ${wozu} Hast du dich an dem Tag, der bei „umsatzsteuerSeit“ steht, erst selbstständig gemacht und nie gewechselt, trag dort stattdessen „immer“ ein. Sonst trag bei der Buchung „kaufAlsKleinunternehmer“ ein: true, wenn du damals Kleinunternehmer warst, sonst false. Es zählt der Tag der Leistung, bei Vorauszahlung der Tag der Zahlung, bei einer Gutschrift der ursprüngliche Kauf.`;
}

/** Vorsteuer aller Buchungen mit demselben Tag der Leistung über der Grenze? Ob es eine Lieferung ist, weiß das Programm nicht, deshalb nur für Hinweise. */
function zusammenUeber(kaeufe: readonly Eingang[], vorsteuer: (b: Eingang) => Cent, grenze: Cent): Eingang[] {
  const jeTag = new Map<Tag, Cent>();
  for (const b of kaeufe) jeTag.set(b.leistungsdatum, (jeTag.get(b.leistungsdatum) ?? 0) + vorsteuer(b));
  return kaeufe.filter((b) => vorsteuer(b) !== 0 && (jeTag.get(b.leistungsdatum) ?? 0) > grenze);
}

/** Bricht ab, wenn für den Zeitraum der Stand bei einem Kauf oder einer Zahlung fehlt oder ein Wechsel nicht zu rechnen ist. */
export function pruefeWechsel(buchhaltung: Buchhaltung, zeitraum: Pick<Zeitraum, "von" | "bis" | "bezeichnung">): void {
  const meldungen = wechselmeldungen(buchhaltung, zeitraum, "voranmeldung");
  if (meldungen.length > 0) throw new SteuernFehler(meldungen);
}

/** Alles, woran die Rechnung für den Zeitraum scheitert. In die Jahreserklärung gehören auch kleinere Berichtigungen (§ 44 Abs. 1 und 3 UStDV). */
export function wechselmeldungen(buchhaltung: Buchhaltung, zeitraum: Pick<Zeitraum, "von" | "bis" | "bezeichnung">, fuer: "voranmeldung" | "jahreserklaerung"): string[] {
  const { firma, jahr } = buchhaltung;
  const drin = (t: Tag): boolean => t >= zeitraum.von && t <= zeitraum.bis;
  const wissen = ladeWissen("umsatzsteuer", jahr);
  const inVoranmeldungAb = wissen.wert("berichtigungInVoranmeldungAb");
  const grenze = fuer === "voranmeldung" ? inVoranmeldungAb : wissen.wert("berichtigungAb");
  const meldungen = offeneVorauszahlungen(firma, buchhaltung.buchungen, jahr).filter((v) => drin(v.datum)).map((v) => v.text);
  const offen: Eingang[] = [];
  for (const b of eingaenge(buchhaltung)) {
    const melde = (text: string): void => { meldungen.push(`Buchung „${b.id}“: ${text}`); };
    if (erwerbNachRechnung(buchhaltung, b) && drin(b.leistungsdatum)) {
      const damals = kleinAm(firma, b.rechnungsdatum, jahr);
      if (damals === null) melde(frageNachRechnungstag(firma, b));
      else if (damals) melde(`Die Rechnung kam am ${tagAlsText(b.rechnungsdatum)}, als du Kleinunternehmer warst, die Ware erst nach dem Wechsel. In welche Voranmeldung Erwerbsteuer und Vorsteuer dann gehören, ist nicht ausdrücklich geregelt. Das wird nicht unterstützt. Frag das Finanzamt.`);
    }
    const jetzt = meldetage(buchhaltung, b).some(drin);
    const zuBerichtigen = drin(b.leistungsdatum) && berichtigungOffen(buchhaltung, b) > grenze;
    if ((jetzt && standUnbekannt(b, jahr)) || zuBerichtigen) offen.push(b);
    else if (jetzt && istErwerb(b) && firma.umsatzsteuer !== "kleinunternehmer" && kleinBeimKauf(firma, b)) {
      melde("Die Ware aus dem EU-Ausland hast du als Kleinunternehmer gekauft. Ob dafür Erwerbsteuer anfällt, hängt von der Erwerbsschwelle ab (§ 1a Abs. 3 UStG). Das wird nicht unterstützt.");
    }
    const zwischendurch = zwischenZahlungUndAbzug(buchhaltung, b);
    if (zwischendurch && drin(zwischendurch.wann) && (zwischendurch.wann !== b.leistungsdatum || vorsteuerOhneRegelung(buchhaltung, b) > grenze)) {
      melde(zwischendurch.text);
      continue;
    }
    const steuer = ausVorauszahlung(buchhaltung, b);
    if (steuer > grenze && drin(b.leistungsdatum)) melde(`Bezahlt vor und geliefert nach dem Wechsel der Besteuerung. Dafür sind ${alsText(steuer)} Vorsteuer zu berichtigen (§ 15a UStG, UStAE Abschnitt 15.3 Abs. 2), bei mehr als ${alsText(inVoranmeldungAb)} schon in der Voranmeldung${fuer === "voranmeldung" ? "" : ", sonst in der Jahreserklärung"} (§ 44 Abs. 3 UStDV). Das wird nicht unterstützt.`);
  }
  if (offen.length > 0) meldungen.push(frage(buchhaltung, offen, fuer === "voranmeldung" ? `im ${zeitraum.bezeichnung}` : `${jahr}`));
  return meldungen;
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
  const vorausgezahlt = new Set(zusammenUeber(kaeufe, (b) => berichtigungOffen(buchhaltung, b), grenze));
  const offen = kaeufe.filter((b) => zuMelden(b) || (standUnbekannt(b, jahr) && inKosten(b)) || vorausgezahlt.has(b));
  if (offen.length > 0) {
    hinweise.push(`${frage(buchhaltung, offen, `${jahr}`)} Bis dahin sind die Kosten so gerechnet, als warst du ${klein ? "schon damals" : "damals kein"} Kleinunternehmer.${offen.some((b) => zuMelden(b) || berichtigungOffen(buchhaltung, b) > inVoranmeldungAb) && firma.voranmeldung !== "befreit" ? " Die Voranmeldung für den betroffenen Zeitraum bricht ab." : ""}`);
  }

  for (const b of kaeufe) if (erwerbNachRechnung(buchhaltung, b) && kleinAm(firma, b.rechnungsdatum, jahr) === null) hinweise.push(`Buchung „${b.id}“: ${frageNachRechnungstag(firma, b)}`);

  for (const b of kaeufe) {
    const zwischendurch = zwischenZahlungUndAbzug(buchhaltung, b);
    if (zwischendurch) hinweise.push(`Buchung „${b.id}“: ${zwischendurch.text}`);
  }

  // Steht vor der Folge, denn gleicher Tag heißt nicht gleiche Lieferung.
  const erstAb = `Bis ${alsText(grenze)} Vorsteuer je Lieferung ist nichts zu berichtigen (§ 44 Abs. 1 UStDV). An-, Teil- und Restzahlungen für dieselbe Lieferung zählen zusammen, verschiedene Käufe nicht.`;
  const wohin = `Bis ${alsText(inVoranmeldungAb)} gehört das in die Umsatzsteuererklärung, darüber schon in die Voranmeldung (§ 44 Abs. 3 UStDV). Das Programm rechnet es nicht.`;
  const ohneRegelung = (b: Eingang): Cent => vorsteuerOhneRegelung(buchhaltung, b);
  const nachholen = klein ? [] : zusammenUeber(kaeufe.filter((b) => b.art === "ausgabe" && !b.korrektur && b.kaufAlsKleinunternehmer), ohneRegelung, grenze);
  if (nachholen.length > 0) hinweise.push(`Als Kleinunternehmer gekauft: ${liste(nachholen)}. Die Umsatzsteuer daraus ist nicht abgezogen. ${erstAb} Ist es mehr und nutzt du den Kauf erst nach dem Wechsel, kann sie nachträglich abziehbar sein (§ 15a UStG, UStAE Abschnitt 15.1 Abs. 5 und 15.3 Abs. 2). ${wohin}`);
  // Auch unter der Grenze: Kam die Rechnung erst nach dem Wechsel, ist offen, ob 15.1 Abs. 5 oder 15.3 Abs. 2 gilt.
  const nichtGeregelt = klein ? [] : kaeufe.filter((b) => {
    const entscheidet = abzugstag(b);
    return entscheidet !== null && b.kaufAlsKleinunternehmer === true && kleinAm(firma, entscheidet, jahr) === false
      && imJahr(b.rechnungsdatum > entscheidet ? b.rechnungsdatum : entscheidet) && ohneRegelung(b) !== 0;
  });
  if (nichtGeregelt.length > 0) hinweise.push(`Als Kleinunternehmer bezahlt, Rechnung und Lieferung erst nach dem Wechsel: ${liste(nichtGeregelt)}. ${alsText(nichtGeregelt.reduce((s, b) => s + ohneRegelung(b), 0))} Umsatzsteuer sind nicht abgezogen (UStAE Abschnitt 15.3 Abs. 2). Ob ein Abzug möglich ist, ist nicht eindeutig geregelt. Frag im Zweifel das Finanzamt.`);
  const zurueck = klein ? zusammenUeber(kaeufe, (b) => ausVorauszahlung(buchhaltung, b), grenze) : [];
  if (zurueck.length > 0) hinweise.push(`Bezahlt vor, geliefert nach dem Wechsel zum Kleinunternehmer: ${liste(zurueck)}. ${erstAb} Ist es mehr, kann die damals abgezogene Vorsteuer zurückgehen (§ 15a UStG, UStAE Abschnitt 15.3 Abs. 2). ${wohin}`);
  const spaeter = zusammenUeber(kaeufe.filter((b) => b.art === "ausgabe" && vorausbezahlt(b) && imJahr(b.zahlungsdatum) && jahrVon(b.leistungsdatum) > jahr), ohneRegelung, grenze);
  if (spaeter.length > 0) hinweise.push(`${jahr} bezahlt, aber erst später geliefert: ${liste(spaeter)}. ${erstAb} Ist es mehr, gilt: ${klein ? "Bist du dann kein Kleinunternehmer mehr, kann die Vorsteuer nachträglich abziehbar sein" : "Bist du dann Kleinunternehmer, kann die Vorsteuer zurückgehen"} (§ 15a UStG, UStAE Abschnitt 15.3 Abs. 2). Trag die Buchung bei einem Wechsel auch in die nächste Datei ein.`);
  return hinweise;
}
