import { alsEinnahme, entnahmesteuer } from "../buchungen/abgang.ts";
import { abziehbareVorsteuer, wertabgaben } from "../buchungen/gemischt.ts";
import { fahrzeugwertabgaben } from "../fahrzeug/umsatzsteuer.ts";
import { ueberlassungsumsaetze } from "../fahrzeug/ueberlassung.ts";
import { AUSGABE_FAELLE, type Anlage, type Ausgabe, type Buchhaltung, type Einnahme, type Firma, VORSCHRIFTEN } from "../buchungen/format.ts";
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
  /** Nur wenn das Geld laut Buchung vor der Änderung zurückfloss: der Tag der Änderung. Das passt nicht zusammen. */
  aenderung?: Tag;
  /** Zeile der Jahreserklärung (Schlüssel im Wissen), wenn die Kennzahl allein sie nicht festlegt */
  jahreszeile?: string;
}

type Tage = Pick<Vorgang, "datum" | "oder" | "aenderung">;

/**
 * Nachlass, Gutschrift, Rückgabe: Es zählt der Tag der Änderung, nie der Beleg (§ 17 Abs. 1 Satz 8, § 18b Satz 4 UStG).
 * Schon gezahltes Entgelt mindert erst die Rückzahlung (UStAE 17.1 Abs. 2 Satz 3). Für Umsatzsteuer, Vorsteuer, Erwerb und § 13b gleich (§ 17 Abs. 1 Satz 2 und 5).
 */
export function korrekturtag(b: Pick<Einnahme, "leistungsdatum" | "zahlungsdatum" | "rechnungBezahlt">): Tage {
  if (b.rechnungBezahlt) return { datum: b.zahlungsdatum, ...(b.zahlungsdatum && b.zahlungsdatum < b.leistungsdatum && { aenderung: b.leistungsdatum }) };
  if (b.rechnungBezahlt === false) return { datum: b.leistungsdatum };
  return b.zahlungsdatum === b.leistungsdatum ? { datum: b.leistungsdatum } : { datum: b.leistungsdatum, oder: b.zahlungsdatum };
}

/** Die Frage, wenn `oder` in einen anderen Zeitraum führt. */
export function frageNachZahlung(ids: readonly string[], bezeichnung: string): string {
  return `War die Rechnung schon bezahlt, als sich der Betrag geändert hat? Davon hängt ab, ob diese Gutschriften in ${bezeichnung} zählen: ${liste(ids)}. Trag dort „rechnungBezahlt“ ein. false: Es zählt der Tag der Änderung („leistungsdatum“). true: Es zählt der Tag, an dem das Geld zurückfließt oder mit einer anderen Rechnung verrechnet wird („zahlungsdatum“). War sie nur zum Teil bezahlt, gilt false, solange der Nachlass höchstens so hoch ist wie der offene Rest. Ist er höher, lege zwei Buchungen an: false für den offenen Rest, true für das, was darüber liegt.`;
}

/** Die Frage, wenn `aenderung` nach der Rückzahlung und in einem anderen Zeitraum liegt. */
export function frageNachRueckzahlung(ids: readonly string[]): string {
  return `Wann floss das Geld zurück? Laut Buchung war das, bevor sich der Betrag geändert hat: ${liste(ids)}. „zahlungsdatum“ ist hier der Tag, an dem das Geld zurückfließt oder mit einer anderen Rechnung verrechnet wird, nicht der Tag, an dem die Rechnung bezahlt wurde. Ist noch nichts zurückgeflossen, trag null ein. Kam das Geld wirklich schon vorher zurück, hat sich der Betrag spätestens da geändert: Trag diesen Tag auch als „leistungsdatum“ ein.`;
}

const liste = (ids: readonly string[]): string => [...new Set(ids)].map((id) => `„${id}“`).join(", ");

/** Rechnungstag, spätestens Ende des Monats nach der Leistung (§ 13 Abs. 1 Nr. 6, § 13b Abs. 2, § 18b UStG). */
export function rechnungSpaetestensFolgemonat(b: { rechnungsdatum: Tag; leistungsdatum: Tag }): Tag {
  return frueherer(b.rechnungsdatum, monatsende(b.leistungsdatum, 1));
}

/** Tag der Leistung, bei Vorauszahlung schon der Tag der Zahlung (§ 13 Abs. 1 Nr. 1 Buchst. a UStG). */
function leistungOderVorauszahlung(b: { leistungsdatum: Tag; zahlungsdatum: Tag | null }): Tag {
  return b.zahlungsdatum ? frueherer(b.leistungsdatum, b.zahlungsdatum) : b.leistungsdatum;
}

type Umsatz = Pick<Einnahme, "id" | "netto" | "steuerfall" | "rechnungsdatum" | "leistungsdatum" | "zahlungsdatum" | "korrektur" | "rechnungBezahlt" | "vorschrift" | "hilfsumsatz">;

/** Zeile der Jahreserklärung für einen steuerfreien Umsatz. undefined: „vorschrift“ oder „hilfsumsatz“ fehlt. */
function steuerfreieZeile(b: Umsatz): string | undefined {
  if (b.steuerfall !== "steuerfrei-mit-vorsteuer" && b.steuerfall !== "steuerfrei-ohne-vorsteuer") return undefined;
  const zeile = VORSCHRIFTEN[b.steuerfall][b.vorschrift ?? ""];
  if (zeile !== "hilfsumsatz") return zeile;
  return { true: "steuerfreiNichtGesamtumsatz", false: "steuerfreiGesamtumsatz" }[String(b.hilfsumsatz)];
}

function ausEinnahme(firma: Firma, b: Umsatz): Vorgang[] {
  // Kleinunternehmer haben steuerpflichtige Umsätze nur aus der Zeit davor. Fällig sind sie höchstens noch bei Zahlung (UStAE 19.7).
  const nachZahlung = firma.umsatzsteuer !== "soll" && (b.steuerfall === "regel-19" || b.steuerfall === "regel-7");
  const eintrag = (kennzahl: string, datum: Tag | null, jahreszeile?: string): Vorgang[] => [{
    id: b.id, kennzahl, betrag: b.netto, ...(b.korrektur && (!nachZahlung || b.rechnungBezahlt) ? korrekturtag(b) : { datum }), ...(jahreszeile === undefined ? {} : { jahreszeile }),
  }];
  const entstehung = nachZahlung ? b.zahlungsdatum : leistungOderVorauszahlung(b);
  switch (b.steuerfall) {
    case "regel-19": return eintrag("81", entstehung, "umsatz19");
    case "regel-7": return eintrag("86", entstehung, "umsatz7");
    // Ohne deutsche Steuer zählt laut Anleitung zum Vordruck der Zeitraum der Leistung, nicht der Zahlung.
    case "eu-lieferung": return eintrag("41", rechnungSpaetestensFolgemonat(b));
    case "steuerfrei-mit-vorsteuer": return eintrag("43", b.leistungsdatum, steuerfreieZeile(b));
    case "steuerfrei-ohne-vorsteuer": return eintrag("48", b.leistungsdatum, steuerfreieZeile(b));
    case "kleinunternehmer": return eintrag("48", b.leistungsdatum, "kleinunternehmer");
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

/** Verkauf wie eine Einnahme, Entnahme am Tag der Entnahme (§ 13 Abs. 1 Nr. 2 UStG). Verschrottung und Verlust sind keine Umsätze. */
function ausAbgang(firma: Firma, b: Anlage): Vorgang[] {
  if (b.abgang?.art === "verkauf") return ausEinnahme(firma, alsEinnahme(b, b.abgang));
  const e = entnahmesteuer(firma, b);
  if (!e || !b.abgang || e.grundlage === 0) return [];
  const ermaessigt = e.satz === AUSGABE_FAELLE["inland-7"];
  return [{ id: b.id, kennzahl: ermaessigt ? "86" : "81", betrag: e.grundlage, datum: b.abgang.datum, jahreszeile: ermaessigt ? "entnahme7" : "entnahme19" }];
}

export function vorgaengeAusBuchungen(buchhaltung: Buchhaltung): Vorgang[] {
  const { jahr, firma, buchungen } = buchhaltung;
  const autos = fahrzeugwertabgaben(buchhaltung).map((w) => ({ kennzahl: "81", jahreszeile: "wertabgabe19", ...w }));
  // Gegen Arbeitsleistung, also entgeltlich: eine andere Zeile der Jahreserklärung als die private Nutzung.
  const firmenwagen = ueberlassungsumsaetze(buchhaltung).map((w) => ({ kennzahl: "81", jahreszeile: "umsatz19", ...w }));
  return [...buchungen.flatMap((b): Vorgang[] => {
    if (b.art === "einnahme") return ausEinnahme(firma, b);
    if (b.art === "ausgabe") return ausEingang(firma, b);
    // Private Nutzung eines ganz zugeordneten Geräts: steuerbar wie ein Umsatz zu 19 %.
    if (b.art === "anlage") return [...ausEingang(firma, b), ...wertabgaben(firma, b, jahr).map((w) => ({ id: b.id, kennzahl: "81", jahreszeile: "wertabgabe19", ...w })), ...ausAbgang(firma, b)];
    return [];
  }), ...autos, ...firmenwagen];
}
