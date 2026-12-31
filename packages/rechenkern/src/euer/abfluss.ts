import { type Tag, jahrVon, keinWerktag, plusTage, tag } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { istVerlaengert } from "../umsatzsteuer/zeitraum.ts";
import type { Firma, Umsatzsteuerzahlung, Wiederkehrend } from "../buchungen/format.ts";

/**
 * Liegt der Tag in der „kurzen Zeit“ um den Wechsel von `jahr` zu `jahr + 1`?
 * Bei zehn Tagen: 22. Dezember bis 10. Januar.
 */
export function inKurzerZeit(t: Tag, jahr: number, tage: number): boolean {
  return t >= plusTage(tag(jahr, 12, 31), 1 - tage) && t <= tag(jahr + 1, 1, tage);
}

export interface Zuordnung {
  jahr: number;
  hinweis?: string;
}

/** Jahr einer Zahlung nach § 11 EStG: Tag der Zahlung, außer bei der 10-Tage-Regel. */
export function jahrDerZahlung(id: string, zahlung: Tag, w: Wiederkehrend | null, tage: number): Zuordnung {
  const jahr = jahrVon(zahlung);
  if (!w || w.gehoertZuJahr === jahr) return { jahr };
  if (Math.abs(w.gehoertZuJahr - jahr) !== 1) {
    throw new SteuernFehler(`Buchung „${id}“: „gehoertZuJahr“ ${w.gehoertZuJahr} passt nicht zur Zahlung ${jahr}.`);
  }
  const wechsel = Math.min(jahr, w.gehoertZuJahr);
  if (inKurzerZeit(zahlung, wechsel, tage) && inKurzerZeit(w.faelligkeit, wechsel, tage)) {
    return { jahr: w.gehoertZuJahr, hinweis: `„${id}“ zählt nach der 10-Tage-Regel zu ${w.gehoertZuJahr}, obwohl ${jahr} gezahlt wurde.` };
  }
  return { jahr, hinweis: `„${id}“ zählt zu ${jahr}: Zahlung oder Fälligkeit liegt außerhalb der 10 Tage um den Jahreswechsel.` };
}

/** Umsatzsteuer an das oder vom Finanzamt. Vorauszahlungen gelten als regelmäßig wiederkehrend. */
export function jahrDerUmsatzsteuer(b: Umsatzsteuerzahlung, firma: Firma, tage: number): Zuordnung {
  const jahr = jahrVon(b.zahlungsdatum);
  const voranmeldung = /^(\d{4})-(?:(\d{2})|Q(\d))$/.exec(b.fuer);
  if (!voranmeldung) return { jahr };
  const steuerjahr = Number(voranmeldung[1]);
  if (steuerjahr !== jahr - 1) return { jahr };

  // Gesetzlicher Fälligkeitstag ohne Verschiebung auf den nächsten Werktag (BFH X R 44/16, H 11 EStH).
  const letzterMonat = voranmeldung[3] ? Number(voranmeldung[3]) * 3 : Number(voranmeldung[2]);
  const faellig = tag(steuerjahr, letzterMonat + 1 + (istVerlaengert(firma, tag(steuerjahr, letzterMonat, 1)) ? 1 : 0), 10);

  if (b.richtung === "erstattet") {
    // Eine Erstattung ist fällig, sobald das Finanzamt zustimmt, also spätestens beim Geldeingang.
    return inKurzerZeit(b.zahlungsdatum, steuerjahr, tage)
      ? { jahr: steuerjahr, hinweis: `„${b.id}“: Umsatzsteuer für ${b.fuer} zählt nach der 10-Tage-Regel zu ${steuerjahr}.` }
      : { jahr };
  }
  if (!inKurzerZeit(faellig, steuerjahr, tage)) return { jahr };

  const nachbuchung = b.lastschrift && b.zahlungsdatum > faellig && b.zahlungsdatum <= plusTage(faellig, 10);
  if (nachbuchung && keinWerktag(faellig)) {
    return { jahr, hinweis: `„${b.id}“: Der 10. Januar ${jahr} war ein ${keinWerktag(faellig)}. Ob die spätere Lastschrift noch zu ${steuerjahr} zählt, ist nicht sicher belegt. Gerechnet wird mit ${jahr}. Bitte klären.` };
  }
  if (nachbuchung || inKurzerZeit(b.zahlungsdatum, steuerjahr, tage)) {
    return { jahr: steuerjahr, hinweis: `„${b.id}“: Umsatzsteuer für ${b.fuer} zählt nach der 10-Tage-Regel zu ${steuerjahr}.` };
  }
  return { jahr };
}
