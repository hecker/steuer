import { abziehbareVorsteuer, wertabgaben } from "../buchungen/gemischt.ts";
import { AUSGABE_FAELLE, type Anlage, type Ausgabe, type Buchhaltung, type Einnahme, type Firma } from "../buchungen/format.ts";
import { type Tag, frueherer, monatsende, spaeterer } from "../gemeinsam/datum.ts";
import { type Cent, prozent } from "../gemeinsam/geld.ts";

/**
 * Ein Betrag für eine Kennzahl der Voranmeldung. Das ist die Schnittstelle zur Berechnung: Eine doppelte
 * Buchführung kann später dieselben Vorgänge liefern, ohne dass sich die Voranmeldung ändert.
 */
export interface Vorgang {
  /** Herkunft, z. B. die id der Buchung */
  id: string;
  kennzahl: string;
  betrag: Cent;
  /** Tag, der den Voranmeldungszeitraum bestimmt. null: noch nicht entstanden, weil nicht bezahlt */
  datum: Tag | null;
  /** Nur bei Gutschriften ohne Angabe, ob die Rechnung schon bezahlt war: der Tag, der dann gelten würde */
  oder?: Tag | null;
}

type Tage = Pick<Vorgang, "datum" | "oder">;

/**
 * Nachlass, Gutschrift, Rückgabe: Es zählt der Tag der Änderung, nie der Beleg (§ 17 Abs. 1 Satz 8, § 18b Satz 4 UStG).
 * Schon gezahltes Entgelt mindert erst die Rückzahlung (UStAE 17.1 Abs. 2 Satz 3). Für Umsatzsteuer, Vorsteuer, Erwerb und § 13b gleich (§ 17 Abs. 1 Satz 2 und 5).
 */
function korrekturtag(b: Einnahme | Ausgabe | Anlage): Tage {
  if (b.rechnungBezahlt !== null) return { datum: b.rechnungBezahlt ? b.zahlungsdatum : b.leistungsdatum };
  return b.zahlungsdatum === b.leistungsdatum ? { datum: b.leistungsdatum } : { datum: b.leistungsdatum, oder: b.zahlungsdatum };
}

/** Rechnungstag, spätestens Ende des Monats nach der Leistung (§ 13 Abs. 1 Nr. 6, § 13b Abs. 2, § 18b UStG). */
function rechnungSpaetestensFolgemonat(b: { rechnungsdatum: Tag; leistungsdatum: Tag }): Tag {
  return frueherer(b.rechnungsdatum, monatsende(b.leistungsdatum, 1));
}

/** Tag der Leistung, bei Vorauszahlung schon der Tag der Zahlung (§ 13 Abs. 1 Nr. 1 Buchst. a UStG). */
function leistungOderVorauszahlung(b: { leistungsdatum: Tag; zahlungsdatum: Tag | null }): Tag {
  return b.zahlungsdatum ? frueherer(b.leistungsdatum, b.zahlungsdatum) : b.leistungsdatum;
}

function ausEinnahme(firma: Firma, b: Einnahme): Vorgang[] {
  const nachZahlung = firma.umsatzsteuer === "ist" && (b.steuerfall === "regel-19" || b.steuerfall === "regel-7");
  const eintrag = (kennzahl: string, datum: Tag | null): Vorgang[] => [{ id: b.id, kennzahl, betrag: b.netto, ...(b.korrektur && !nachZahlung ? korrekturtag(b) : { datum }) }];
  const entstehung = nachZahlung ? b.zahlungsdatum : leistungOderVorauszahlung(b);
  switch (b.steuerfall) {
    case "regel-19": return eintrag("81", entstehung);
    case "regel-7": return eintrag("86", entstehung);
    // Ohne deutsche Steuer zählt laut Anleitung zum Vordruck der Zeitraum der Leistung, nicht der Zahlung.
    case "eu-lieferung": return eintrag("41", rechnungSpaetestensFolgemonat(b));
    case "steuerfrei-mit-vorsteuer": return eintrag("43", b.leistungsdatum);
    case "steuerfrei-ohne-vorsteuer":
    case "kleinunternehmer": return eintrag("48", b.leistungsdatum);
    case "13b-kunde-schuldet": return eintrag("60", b.leistungsdatum);
    case "eu-leistung": return eintrag("21", b.leistungsdatum);
    case "ausland": return eintrag("45", b.leistungsdatum);
    case "kein-umsatz": return [];
  }
}

function ausEingang(firma: Firma, b: Ausgabe | Anlage): Vorgang[] {
  const vorsteuer = (kennzahl: string, steuer: Cent, datum: Tag): Vorgang[] => {
    const betrag = abziehbareVorsteuer(firma, b, steuer);
    return betrag === 0 ? [] : [{ id: b.id, kennzahl, betrag, ...tage(datum) }];
  };
  const tage = (datum: Tag): Tage => (b.korrektur ? korrekturtag(b) : { datum });
  const steuer = prozent(b.netto, AUSGABE_FAELLE[b.steuerfall]);

  switch (b.steuerfall) {
    case "ohne-umsatzsteuer":
      return [];
    case "inland-19":
    case "inland-7":
      // Rechnung muss vorliegen, dazu Leistung oder Vorauszahlung (§ 15 Abs. 1 Satz 1 Nr. 1 UStG).
      return vorsteuer("66", b.steuer, spaeterer(b.rechnungsdatum, leistungOderVorauszahlung(b)));
    case "eu-erwerb-19":
    case "eu-erwerb-7": {
      const datum = rechnungSpaetestensFolgemonat(b);
      return [{ id: b.id, kennzahl: b.steuerfall === "eu-erwerb-19" ? "89" : "93", betrag: b.netto, ...tage(datum) }, ...vorsteuer("61", steuer, datum)];
    }
    case "13b-eu-19":
    case "13b-eu-7":
    case "13b-drittland-19":
    case "13b-drittland-7": {
      const eu = b.steuerfall.startsWith("13b-eu");
      const frueheste = leistungOderVorauszahlung(b);
      // EU: Zeitraum der Leistung. Sonst: Rechnung, spätestens Folgemonat. Vorauszahlung zieht beides vor (§ 13b Abs. 1, 2 und 4 UStG).
      let datum = frueheste;
      if (!eu) {
        datum = rechnungSpaetestensFolgemonat(b);
        if (b.zahlungsdatum && b.zahlungsdatum < b.leistungsdatum) datum = frueherer(datum, b.zahlungsdatum);
      }
      return [
        { id: b.id, kennzahl: eu ? "46" : "84", betrag: b.netto, ...tage(datum) },
        { id: b.id, kennzahl: eu ? "47" : "85", betrag: steuer, ...tage(datum) },
        // Vorsteuer erst, wenn geleistet oder vorausgezahlt ist (§ 15 Abs. 1 Satz 1 Nr. 4 UStG).
        ...vorsteuer("67", steuer, spaeterer(datum, frueheste)),
      ];
    }
  }
}

export function vorgaengeAusBuchungen({ jahr, firma, buchungen }: Buchhaltung): Vorgang[] {
  return buchungen.flatMap((b) => {
    if (b.art === "einnahme") return ausEinnahme(firma, b);
    if (b.art === "ausgabe") return ausEingang(firma, b);
    // Private Nutzung eines ganz zugeordneten Geräts: steuerbar wie ein Umsatz zu 19 %.
    if (b.art === "anlage") return [...ausEingang(firma, b), ...wertabgaben(firma, b, jahr).map((w) => ({ id: b.id, kennzahl: "81", ...w }))];
    return [];
  });
}
