import { type Tag, jahrVon, tagAlsText } from "../gemeinsam/datum.ts";
import { alsText } from "../gemeinsam/geld.ts";
import { type Buchung, EINNAHME_FAELLE, type Einnahme, type Firma } from "./format.ts";

const istKlein = (firma: Firma): boolean => firma.umsatzsteuer === "kleinunternehmer";

/** Einnahme, deren Umsatzsteuer schon mit der Zahlung entsteht. Ohne deutsche Steuer zählt nur der Tag der Leistung. */
const zaehltBeiZahlung = (b: Buchung): b is Einnahme & { zahlungsdatum: Tag } =>
  b.art === "einnahme" && !b.korrektur && b.zahlungsdatum !== null && (EINNAHME_FAELLE[b.steuerfall] > 0 || b.steuerfall === "kleinunternehmer");

/**
 * Geld in einem früheren Jahr als die Leistung: Es zählt der Stand am Tag der Leistung, die Steuer entsteht aber schon mit der
 * Zahlung. Lag dazwischen ein Wechsel, fehlt sie oder ist zurückzuholen (UStAE 19.7). In welchem Zeitraum, ist nicht ausdrücklich geregelt.
 */
export function offeneVorauszahlungen(firma: Firma, buchungen: readonly Buchung[], jahr: number): { leistungsdatum: Tag; text: string }[] {
  const klein = istKlein(firma);
  return buchungen.flatMap((b) => {
    if (!zaehltBeiZahlung(b) || jahrVon(b.leistungsdatum) !== jahr || jahrVon(b.zahlungsdatum) >= jahr || b.zahlungAlsKleinunternehmer === klein) return [];
    const zahlung = tagAlsText(b.zahlungsdatum);
    const text = b.zahlungAlsKleinunternehmer === null
      ? `„zahlungAlsKleinunternehmer“ fehlt: Das Geld kam schon am ${zahlung}. Warst du an dem Tag Kleinunternehmer? true oder false. Davon hängt ab, ob die Umsatzsteuer stimmt.`
      : klein
        ? `Das Geld kam am ${zahlung}, als du noch kein Kleinunternehmer warst. Geleistet hast du erst nach dem Wechsel. Hast du die Zahlung damals versteuert, bekommst du die Umsatzsteuer zurück (UStAE Abschnitt 19.7 Abs. 6). Stand sie auf einer Rechnung, schuldest du sie, bis die Rechnung berichtigt ist (§ 14c Abs. 1 UStG). Das wird nicht unterstützt.`
        : `Das Geld kam am ${zahlung}, als du Kleinunternehmer warst. Geleistet hast du erst nach dem Wechsel, deshalb ist der Umsatz voll steuerpflichtig: ${alsText(b.steuer)} Umsatzsteuer (UStAE Abschnitt 19.7 Abs. 1). In welche Voranmeldung sie gehört, steht dort nicht. Das wird nicht unterstützt. Frag das Finanzamt.`;
    return [{ leistungsdatum: b.leistungsdatum, text: `Buchung „${b.id}“: ${text}` }];
  });
}

/** Prüft die Angabe und weist auf Vorauszahlungen hin, bei denen ein Wechsel der Besteuerung zählt. */
export function pruefeVorauszahlungen(firma: Firma, buchungen: readonly Buchung[], jahr: number, fehler: string[], hinweise: string[]): void {
  for (const b of buchungen) {
    if (b.art !== "einnahme") continue;
    if (b.zahlungAlsKleinunternehmer !== null) {
      if (b.zahlungsdatum === null) fehler.push(`Buchung „${b.id}“: „zahlungAlsKleinunternehmer“ passt nur zu einem „zahlungsdatum“.`);
      else if (jahrVon(b.zahlungsdatum) === jahr && b.zahlungAlsKleinunternehmer !== istKlein(firma)) {
        fehler.push(`Buchung „${b.id}“: „zahlungAlsKleinunternehmer“ passt nicht zur Firma. Bei einer Zahlung in ${jahr} gilt „umsatzsteuer“ der Firma.`);
      }
    }
    if (zaehltBeiZahlung(b) && jahrVon(b.zahlungsdatum) === jahr && jahrVon(b.leistungsdatum) > jahr) {
      hinweise.push(`Buchung „${b.id}“: Das Geld kam vor der Leistung. ${istKlein(firma) ? "Bist du am Tag der Leistung kein Kleinunternehmer mehr, fällt doch Umsatzsteuer an" : "Bist du am Tag der Leistung Kleinunternehmer, ist die Umsatzsteuer zurückzuholen"} (UStAE Abschnitt 19.7). Trag die Buchung bei einem Wechsel auch in die Datei für ${jahrVon(b.leistungsdatum)} ein.`);
    }
  }
  hinweise.push(...offeneVorauszahlungen(firma, buchungen, jahr).map((v) => `${v.text} ${firma.voranmeldung === "befreit" ? "Das betrifft die Jahreserklärung." : "Die Voranmeldung für diesen Zeitraum bricht ab."}`));
}
