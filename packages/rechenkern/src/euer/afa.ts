import { type Tag, jahrVon, monatVon } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, anteil } from "../gemeinsam/geld.ts";

export interface AfaJahr {
  buchwertAnfangCent: Cent;
  zugangCent: Cent;
  afaCent: Cent;
  /** Restbuchwert beim Verkauf, bei der Entnahme, der Verschrottung oder dem Verlust, sonst 0 */
  abgangCent: Cent;
  buchwertEndeCent: Cent;
}

/**
 * Lineare AfA (§ 7 Abs. 1 EStG), im ersten Jahr nur ab dem Monat der Anschaffung.
 * Gerechnet wird auf den Cent, die Summe über alle Jahre ist genau der Kaufpreis.
 * Mit `abgang` endet sie mit dessen Monat (R 7.4 Abs. 8 EStR), der Rest ist der Restbuchwert.
 * `buchwertVorjahr` übernimmt den Wert eines bestehenden Anlageverzeichnisses.
 */
export function lineareAfa(kosten: Cent, anschaffung: Tag, jahre: number, jahr: number, buchwertVorjahr: Cent | null, id: string, abgang: Tag | null = null): AfaJahr {
  const gesamt = jahre * 12;
  const start = jahrVon(anschaffung) * 12 + monatVon(anschaffung) - 1;
  const vergangen = (y: number): number => Math.min(gesamt, Math.max(0, (y + 1) * 12 - start));
  const vorher = vergangen(jahr - 1);
  const bisher = abgang !== null && jahrVon(abgang) === jahr ? Math.min(vergangen(jahr), jahr * 12 + monatVon(abgang) - start) : vergangen(jahr);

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
  const rest = basis - afa;
  const weg = abgang !== null && jahrVon(abgang) === jahr;
  return { buchwertAnfangCent: anfang, zugangCent: zugang ? kosten : 0, afaCent: afa, abgangCent: weg ? rest : 0, buchwertEndeCent: weg ? 0 : rest };
}

/** Computer und Software mit einjähriger Nutzungsdauer: voller Abzug im Jahr der Anschaffung. */
export function digitaleAfa(kosten: Cent, anschaffung: Tag, jahr: number): AfaJahr {
  const zugang = jahrVon(anschaffung) === jahr ? kosten : 0;
  return { buchwertAnfangCent: 0, zugangCent: zugang, afaCent: zugang, abgangCent: 0, buchwertEndeCent: 0 };
}
