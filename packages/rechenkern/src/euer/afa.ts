import { type Tag, jahrVon, monatVon } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, anteil } from "../gemeinsam/geld.ts";

export interface AfaJahr {
  buchwertAnfangCent: Cent;
  zugangCent: Cent;
  afaCent: Cent;
  buchwertEndeCent: Cent;
}

/**
 * Lineare AfA (§ 7 Abs. 1 EStG), im ersten Jahr nur ab dem Monat der Anschaffung.
 * Gerechnet wird auf den Cent, die Summe über alle Jahre ist genau der Kaufpreis.
 * `buchwertVorjahr` übernimmt den Wert eines bestehenden Anlageverzeichnisses.
 */
export function lineareAfa(kosten: Cent, anschaffung: Tag, jahre: number, jahr: number, buchwertVorjahr: Cent | null, id: string): AfaJahr {
  const gesamt = jahre * 12;
  const start = jahrVon(anschaffung) * 12 + monatVon(anschaffung) - 1;
  const vergangen = (y: number): number => Math.min(gesamt, Math.max(0, (y + 1) * 12 - start));
  const vorher = vergangen(jahr - 1);
  const bisher = vergangen(jahr);

  const zugang = jahrVon(anschaffung) === jahr;
  const anfang = zugang ? 0 : (buchwertVorjahr ?? kosten - anteil(kosten, vorher, gesamt));
  if (anfang > kosten) throw new SteuernFehler(`Buchung „${id}“: „buchwertVorjahr“ ist höher als die Anschaffungskosten.`);
  const basis = zugang ? kosten : anfang;
  const restmonate = gesamt - vorher;
  if (restmonate === 0 && anfang > 0) {
    throw new SteuernFehler(`Buchung „${id}“: Die Nutzungsdauer ist abgelaufen, es gibt aber noch einen Buchwert. Bitte Nutzungsdauer prüfen.`);
  }
  const afa = restmonate === 0 ? 0
    : zugang || buchwertVorjahr !== null ? anteil(basis, bisher - vorher, restmonate)
    : anteil(kosten, bisher, gesamt) - anteil(kosten, vorher, gesamt);
  return { buchwertAnfangCent: anfang, zugangCent: zugang ? kosten : 0, afaCent: afa, buchwertEndeCent: basis - afa };
}

/** Computer und Software mit einjähriger Nutzungsdauer: voller Abzug im Jahr der Anschaffung. */
export function digitaleAfa(kosten: Cent, anschaffung: Tag, jahr: number): AfaJahr {
  const zugang = jahrVon(anschaffung) === jahr ? kosten : 0;
  return { buchwertAnfangCent: 0, zugangCent: zugang, afaCent: zugang, buchwertEndeCent: 0 };
}
