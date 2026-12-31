import { type Tag, jahrVon, tagAlsText } from "../gemeinsam/datum.ts";
import { type Cent, alsText } from "../gemeinsam/geld.ts";
import { kleinBeimVerkauf } from "./abgang.ts";
import { einmalAntworten } from "./kaufstatus.ts";
import { type Buchung, EINNAHME_FAELLE, type Einnahme, type EinnahmeFall, type Firma } from "./format.ts";

const istKlein = (firma: Firma): boolean => firma.umsatzsteuer === "kleinunternehmer";

/** Umsatzsteuer entsteht schon mit der Zahlung. Ohne deutsche Steuer zählt nur der Tag der Leistung. */
const steuerBeiZahlung = (steuerfall: EinnahmeFall): boolean => EINNAHME_FAELLE[steuerfall] > 0 || steuerfall === "kleinunternehmer";
const zaehltBeiZahlung = (b: Buchung): b is Einnahme & { zahlungsdatum: Tag } =>
  b.art === "einnahme" && !b.korrektur && b.zahlungsdatum !== null && steuerBeiZahlung(b.steuerfall);

/**
 * Geld in einem früheren Jahr als die Leistung oder der Verkauf eines Anlageguts: Es zählt der Stand am Tag der Leistung, die Steuer
 * entsteht aber schon mit der Zahlung. Lag dazwischen ein Wechsel, fehlt sie oder ist zurückzuholen (UStAE 19.7). In welchem Zeitraum,
 * ist nicht ausdrücklich geregelt. `datum` liegt in dem Zeitraum, der deshalb nicht zu rechnen ist.
 */
export function offeneVorauszahlungen(firma: Firma, buchungen: readonly Buchung[], jahr: number): { datum: Tag; text: string }[] {
  const klein = istKlein(firma);
  const pruefe = (id: string, leistung: Tag, gezahlt: Tag, steuer: Cent, damals: boolean | null, geleistet: string, umsatz: string): { datum: Tag; text: string }[] => {
    if (jahrVon(leistung) !== jahr || jahrVon(gezahlt) >= jahr || damals === klein) return [];
    const zahlung = tagAlsText(gezahlt);
    const text = damals === null
      ? `„zahlungAlsKleinunternehmer“ fehlt: Das Geld kam schon am ${zahlung}. Warst du an dem Tag Kleinunternehmer? ${firma.umsatzsteuerSeit === null ? `${einmalAntworten(firma)} Reicht das nicht, trag bei der Buchung ` : ""}true oder false${firma.umsatzsteuerSeit === null ? " ein" : ""}. Davon hängt ab, ob die Umsatzsteuer stimmt.`
      : klein
        ? `Das Geld kam am ${zahlung}, als du noch kein Kleinunternehmer warst. ${geleistet} hast du erst nach dem Wechsel. Hast du die Zahlung damals versteuert, bekommst du die Umsatzsteuer zurück (UStAE Abschnitt 19.7 Abs. 6). Stand sie auf einer Rechnung, schuldest du sie, bis die Rechnung berichtigt ist (§ 14c Abs. 1 UStG). Das wird nicht unterstützt.`
        : `Das Geld kam am ${zahlung}, als du Kleinunternehmer warst. ${geleistet} hast du erst nach dem Wechsel, deshalb ist der ${umsatz} voll steuerpflichtig: ${alsText(steuer)} Umsatzsteuer (UStAE Abschnitt 19.7 Abs. 1). In welche Voranmeldung sie gehört, steht dort nicht. Das wird nicht unterstützt. Frag das Finanzamt.`;
    return [{ datum: leistung, text: `Buchung „${id}“: ${text}` }];
  };
  return buchungen.flatMap((b) => {
    if (zaehltBeiZahlung(b)) return pruefe(b.id, b.leistungsdatum, b.zahlungsdatum, b.steuer, b.zahlungAlsKleinunternehmer, "Geleistet", "Umsatz");
    const v = b.art === "anlage" && b.abgang?.art === "verkauf" ? b.abgang : null;
    if (!v || v.zahlungsdatum === null) return [];
    // Bei einem späteren Verkauf verrät der Steuerfall den Wechsel schon in der Datei für das Jahr der Zahlung.
    if (jahrVon(v.zahlungsdatum) === jahr && jahrVon(v.datum) > jahr && kleinBeimVerkauf(firma, v, jahr) !== klein) {
      return [{ datum: v.zahlungsdatum, text: `Buchung „${b.id}“: Bezahlt ${jahr}, verkauft erst ${jahrVon(v.datum)} und dazwischen ein Wechsel der Besteuerung. Das wird nicht unterstützt.` }];
    }
    return steuerBeiZahlung(v.steuerfall) ? pruefe(b.id, v.datum, v.zahlungsdatum, v.steuer, v.zahlungAlsKleinunternehmer, "Verkauft", "Verkauf") : [];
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
