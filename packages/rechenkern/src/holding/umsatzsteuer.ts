import type { Ausgabe, AusgabeFall, Firma } from "../buchungen/format.ts";
import { type Tag, jahrVon, tag, tagAlsText } from "../gemeinsam/datum.ts";
import { type Cent, alsText, anteil, summe } from "../gemeinsam/geld.ts";
import { type Voranmeldung, ausVorgaengen } from "../umsatzsteuer/voranmeldung.ts";
import { type Vorgang, vorgaengeAusBuchungen } from "../umsatzsteuer/vorgaenge.ts";
import { leseZeitraum } from "../umsatzsteuer/zeitraum.ts";
import type { Auslandsleistung, Holding, HoldingUmsatzsteuer, HoldingVorgang } from "./format.ts";

type Kosten = Extract<HoldingVorgang, { art: "kosten" }>;

export interface Einordnung {
  ergebnis: "steuer-nach-13b" | "keine-deutsche-steuer" | "offen";
  /** Bei „offen“ der Fall, der höchstens eintritt */
  steuerfall: Extract<AusgabeFall, `13b-${string}`> | null;
  grund: string;
}

export interface Auslandsrechnung {
  text: string;
  rechnungstag: Tag;
  betragCent: Cent;
  ergebnis: Einordnung["ergebnis"];
  grund: string;
  /** Geschuldete Umsatzsteuer, bei „offen“ 0 */
  steuerCent: Cent;
  /** Davon als Vorsteuer abziehbar */
  vorsteuerCent: Cent;
  /** Nur bei „offen“: so viel Umsatzsteuer kann höchstens dazukommen */
  moeglicheSteuerCent: Cent;
}

export interface Umsatzsteuermeldung {
  zeitraum: string;
  frist: Tag;
  /** Positiv zahlen, negativ Erstattung */
  zahlungCent: Cent;
  nullmeldung: boolean;
  positionen: Voranmeldung["positionen"];
}

export interface Holdingumsatzsteuer {
  status: HoldingUmsatzsteuer["status"];
  auslandsrechnungen: Auslandsrechnung[];
  geschuldetCent: Cent;
  vorsteuerCent: Cent;
  voranmeldungen: Umsatzsteuermeldung[];
  jahreserklaerungNoetig: boolean;
}

/** Was eine Rechnung für die Umsatzsteuer bedeutet */
export interface Umsatzsteuerfall {
  vorgaenge: Vorgang[];
  steuer: Cent;
  /** Abziehbare Vorsteuer, auch aus deutschen Rechnungen */
  vorsteuer: Cent;
  ausland: Auslandsrechnung | null;
}

/** Wer schuldet die Umsatzsteuer für eine Leistung aus dem Ausland? */
export function ordneEin(u: HoldingUmsatzsteuer, a: Auslandsleistung): Einordnung {
  const fall = (herkunft: "eu" | "drittland"): Einordnung["steuerfall"] => `13b-${herkunft}-${a.steuersatz}`;
  const keine = (grund: string): Einordnung => ({ ergebnis: "keine-deutsche-steuer", steuerfall: null, grund });
  const offen = (grund: string): Einordnung => ({ ergebnis: "offen", steuerfall: fall(a.anbieter), grund });

  if (a.leistung === "unklar") return offen("Es ist nicht geklärt, was der Anbieter geleistet hat.");
  if (a.leistung === "steuerfreie-finanzleistung") {
    return a.rechnungssteuer === "keine"
      ? keine("Kontoführung und Zahlungsverkehr sind steuerfrei (§ 4 Nr. 8 UStG). § 13b UStG gilt nur für steuerpflichtige Leistungen.")
      : offen("Die Leistung soll steuerfrei sein, auf der Rechnung steht aber Umsatzsteuer. Bitte beim Anbieter klären.");
  }
  if (a.leistung === "vor-ort-im-ausland") {
    return a.rechnungssteuer === "deutsch"
      ? offen("Eine Leistung vor Ort im Ausland kann keine deutsche Umsatzsteuer haben. Bitte beim Anbieter klären.")
      : keine("Die Leistung fand im Ausland statt und ist dort zu versteuern (§ 3a Abs. 3 UStG).");
  }
  if (u.status === "unklar") return offen("Ob die Holding Unternehmer ist, ist nicht geklärt. Davon hängt ab, wer die Steuer schuldet.");

  if (u.status !== "nicht-unternehmer" || u.ustIdNr) {
    const wer = u.status === "nicht-unternehmer"
      ? "Die Holding ist kein Unternehmer, hat aber eine USt-IdNr. Sie wird deshalb wie ein Unternehmer behandelt (§ 3a Abs. 2 Satz 3 UStG) und schuldet die deutsche Umsatzsteuer"
      : `Die Holding schuldet die deutsche Umsatzsteuer${u.status === "kleinunternehmer" ? ", auch als Kleinunternehmer" : ""}`;
    const zuUnrecht = {
      keine: "",
      auslaendisch: " Die ausländische Steuer auf der Rechnung gehört dort nicht hin. Sie ist keine deutsche Vorsteuer. Bitte eine berichtigte Rechnung und das Geld zurück verlangen. Bis dahin bleibt sie Aufwand.",
      deutsch: " Die deutsche Steuer auf der Rechnung ist falsch und keine Vorsteuer (§ 14c UStG). Bitte eine berichtigte Rechnung und das Geld zurück verlangen. Hat eine deutsche Niederlassung geleistet, ist der Anbieter als „inland“ einzutragen.",
    }[a.rechnungssteuer];
    return { ergebnis: "steuer-nach-13b", steuerfall: fall(a.anbieter), grund: `${wer} (§ 13b Abs. 5 UStG).${zuUnrecht}` };
  }

  if (a.leistung === "digital") {
    if (a.rechnungssteuer === "deutsch") return offen("Der Anbieter hat deutsche Umsatzsteuer berechnet, wie bei Privatkunden. Nach dem Wortlaut von § 13b Abs. 5 UStG schuldet aber die Holding als juristische Person die Steuer. Bitte mit dem Finanzamt oder einer Steuerberatung klären.");
    if (a.rechnungssteuer === "auslaendisch") {
      return a.anbieter === "eu"
        ? offen("Digitale Leistungen sind in Deutschland zu versteuern, außer bei sehr kleinen Anbietern aus der EU (§ 3a Abs. 5 UStG). Bitte beim Anbieter klären, warum ausländische Steuer auf der Rechnung steht.")
        : offen("Digitale Leistungen sind in Deutschland zu versteuern (§ 3a Abs. 5 UStG), auf der Rechnung steht aber ausländische Steuer. Bitte beim Anbieter klären.");
    }
    // Nicht nach § 3a Abs. 2 im Inland, deshalb auch bei EU-Anbietern § 13b Abs. 2 Nr. 1 statt Abs. 1.
    return {
      ergebnis: "steuer-nach-13b", steuerfall: fall("drittland"),
      grund: "Digitale Leistungen sind in Deutschland zu versteuern (§ 3a Abs. 5 UStG). Nach dem Wortlaut von § 13b Abs. 5 UStG schuldet die Holding als juristische Person die Steuer, auch wenn sie kein Unternehmer ist. Eine ausdrückliche Aussage der Verwaltung zu diesem Fall haben wir nicht gefunden.",
    };
  }
  return a.rechnungssteuer === "deutsch"
    ? offen("Die Holding ist kein Unternehmer und hat keine USt-IdNr. Die Leistung ist dann im Land des Anbieters zu versteuern, auf der Rechnung steht aber deutsche Steuer. Bitte beim Anbieter klären.")
    : keine("Die Holding ist kein Unternehmer und hat keine USt-IdNr. Die Leistung ist im Land des Anbieters zu versteuern (§ 3a Abs. 1 UStG). Steuer von dort gehört zu den Kosten.");
}

/** Der Rechenkern der Voranmeldung kennt nur Firmen. Ohne Vorsteuerabzug rechnet er wie beim Kleinunternehmer. */
export function alsFirma(h: Holding): Firma {
  return {
    name: h.gesellschaft.name, rechtsform: h.gesellschaft.rechtsform,
    umsatzsteuer: h.umsatzsteuer.status === "vorsteuerabzug" ? "soll" : "kleinunternehmer",
    voranmeldung: h.umsatzsteuer.voranmeldung, dauerfristverlaengerung: false, sondervorauszahlung: null, gruendung: null, gesamtumsatzVorjahr: null, umsatzsteuerSeit: null,
  };
}

const kennzahlen = (vorgaenge: readonly Vorgang[], gesucht: readonly string[]): Cent => summe(vorgaenge.filter((v) => gesucht.includes(v.kennzahl)).map((v) => v.betrag));
const STEUER = ["47", "85"];
const VORSTEUER = ["66", "67"];

/** Anzahlungen ziehen die Umsatzsteuer für ihren Teil vor. Alles andere zählt zusammen, damit nichts doppelt rundet. */
function teile(v: Kosten, leistung: Tag): { datum: Tag | null; von: Cent; bis: Cent }[] {
  const jeTag = new Map<Tag | null, Cent>();
  for (const z of v.zahlungen) {
    const datum = z.datum !== null && z.datum < leistung ? z.datum : null;
    jeTag.set(datum, (jeTag.get(datum) ?? 0) + z.betrag);
  }
  let von = 0;
  return [...jeTag].map(([datum, betrag]) => ({ datum, von, bis: (von += betrag) }));
}

export function umsatzsteuerfall(h: Holding, v: Kosten): Umsatzsteuerfall {
  const { ausland: a } = v;
  const rechne = (steuerfall: AusgabeFall, netto: Cent, steuer: Cent, leistungsdatum: Tag, vorsteuerabzug: boolean): Vorgang[] => {
    const buchungen = teile(v, leistungsdatum).map(({ datum, von, bis }): Ausgabe => ({
      art: "ausgabe", id: `${v.text} (${tagAlsText(v.datum)})`, text: v.text, beleg: null, notiz: null, steuerfall, vorsteuerabzug, leistungsdatum,
      netto: anteil(netto, bis, v.betrag) - anteil(netto, von, v.betrag), steuer: anteil(steuer, bis, v.betrag) - anteil(steuer, von, v.betrag),
      rechnungsdatum: v.datum, zahlungsdatum: datum, kategorie: "uebrige", empfaenger: null, negativerTeil: false, zahlbetrag: null, korrektur: false, rechnungBezahlt: null, wiederkehrend: null, gemischteNutzung: null, kaufAlsKleinunternehmer: null,
    }));
    return vorgaengeAusBuchungen({ jahr: h.jahr, firma: alsFirma(h), buchungen });
  };
  if (!a) {
    const vorgaenge = v.vorsteuer === 0 ? [] : rechne("inland-19", v.betrag - v.vorsteuer, v.vorsteuer, v.leistungsdatum ?? v.datum, true);
    return { vorgaenge, steuer: 0, vorsteuer: v.vorsteuer, ausland: null };
  }
  const { ergebnis, steuerfall, grund } = ordneEin(h.umsatzsteuer, a);
  const gerechnet = steuerfall === null ? [] : rechne(steuerfall, a.entgelt, 0, a.leistungsdatum, a.vorsteuerabzug);
  const vorgaenge = ergebnis === "offen" ? [] : gerechnet;
  const [steuer, vorsteuer] = [kennzahlen(vorgaenge, STEUER), kennzahlen(vorgaenge, VORSTEUER)];
  return {
    vorgaenge, steuer, vorsteuer,
    ausland: {
      text: v.text, rechnungstag: v.datum, betragCent: v.betrag, ergebnis, grund, steuerCent: steuer, vorsteuerCent: vorsteuer,
      moeglicheSteuerCent: ergebnis === "offen" ? kennzahlen(gerechnet, STEUER) : 0,
    },
  };
}

export function umsatzsteuerJahr(h: Holding, faelle: readonly Umsatzsteuerfall[]): Holdingumsatzsteuer {
  const vorgaenge = faelle.flatMap((f) => f.vorgaenge);
  const { status, voranmeldung } = h.umsatzsteuer;
  const schluessel = voranmeldung === "quartal"
    ? [1, 2, 3, 4].map((q) => `${h.jahr}-Q${q}`)
    : Array.from({ length: 12 }, (_, i) => tag(h.jahr, i + 1, 1).slice(0, 7));
  const voranmeldungen = schluessel
    .map((s) => ausVorgaengen(alsFirma(h), leseZeitraum(s), vorgaenge))
    // Wer nur § 13b-Steuer schuldet, meldet nur Zeiträume mit solcher Steuer (§ 18 Abs. 4a UStG).
    .filter((m) => status === "vorsteuerabzug" || m.positionen.some((p) => STEUER.includes(p.kennzahl)))
    .flatMap((m) => (m.frist ? [{ zeitraum: m.zeitraum.bezeichnung, frist: m.frist.faellig, zahlungCent: m.vorauszahlungCent, nullmeldung: m.nullmeldung, positionen: m.positionen }] : []));
  return {
    status,
    auslandsrechnungen: faelle.flatMap((f) => (f.ausland ? [f.ausland] : [])),
    geschuldetCent: summe(faelle.map((f) => f.steuer)),
    vorsteuerCent: summe(faelle.map((f) => f.vorsteuer)),
    voranmeldungen,
    jahreserklaerungNoetig: voranmeldungen.length > 0,
  };
}

/** Solange eine Rechnung offen ist, fehlt ihre Umsatzsteuer in Ergebnis und Bilanz. */
export function offeneAuslandsrechnungen(u: Holdingumsatzsteuer): string[] {
  const offen = u.auslandsrechnungen.filter((r) => r.ergebnis === "offen");
  if (offen.length === 0) return [];
  return [`Vorläufiges Ergebnis: Bei ${offen.length === 1 ? "einer Rechnung" : `${offen.length} Rechnungen`} aus dem Ausland ist die Umsatzsteuer offen. Es können bis zu ${alsText(summe(offen.map((r) => r.moeglicheSteuerCent)))} dazukommen. Sie sind nicht gebucht. ${offen.map((r) => `„${r.text}“ (${tagAlsText(r.rechnungstag)}): ${r.grund}`).join(" ")} Trag ein, was du geklärt hast, und rechne neu.`];
}

export function umsatzsteuerHinweise(h: Holding, u: Holdingumsatzsteuer, faelle: readonly Umsatzsteuerfall[]): string[] {
  const hinweise: string[] = offeneAuslandsrechnungen(u);
  if (u.status === "unklar") hinweise.push("Ob die Holding umsatzsteuerlich Unternehmer ist, ist offen. Wer nur Beteiligungen hält und nichts gegen Entgelt leistet, ist es nicht (§ 2 UStG).");
  if ((u.status === "kleinunternehmer" || u.status === "vorsteuerabzug") && h.zweck.tatsaechlich === "nur-beteiligungen") {
    hinweise.push("Die Holding hält nur Beteiligungen, ist aber als Unternehmer eingetragen. Wer nur hält, ist kein Unternehmer und darf keine Vorsteuer abziehen (§ 2 UStG). Bitte klären.");
  }
  if (u.status === "vorsteuerabzug") {
    hinweise.push("Vorsteuer gibt es nur für Kosten, die zu steuerpflichtigen Leistungen gehören, nicht für das Halten oder Verkaufen von Beteiligungen und nicht für Darlehen (§ 15 Abs. 2 UStG). Steuerfreie Zinsen gehören in die Voranmeldung, sind hier aber nicht enthalten.");
  }
  const erstattungen = h.vorgaenge.filter((v) => v.art === "kostenerstattung");
  // Die Rechnung kann aus einem früheren Jahr sein, deshalb zählt nicht, ob dieses Jahr Steuer anfällt.
  if (erstattungen.length > 0) {
    hinweise.push(`Bitte klären: ${erstattungen.map((v) => `„${v.text}“`).join(", ")}. Gehört die Erstattung zu einer Rechnung mit Vorsteuer oder § 13b-Steuer, auch aus einem früheren Jahr, kann auch diese Steuer sinken, in der Voranmeldung für den Tag der Rückzahlung (§ 17 Abs. 1 UStG). Zahlt der Anbieter nur zu Unrecht berechnete ausländische Steuer zurück, bleibt die § 13b-Steuer gleich. Das rechnet das Programm nicht.`);
  }
  const frueher = faelle.flatMap((f) => f.vorgaenge.filter((v) => STEUER.includes(v.kennzahl) && v.datum !== null && jahrVon(v.datum) < h.jahr));
  for (const v of frueher) {
    hinweise.push(`„${v.id}“: ${alsText(v.betrag)} Umsatzsteuer nach § 13b UStG gehören in eine Voranmeldung des Jahres ${v.datum?.slice(0, 4)}, weil die Leistung dort lag. Hier sind sie als Schuld gebucht, in den Meldungen für ${h.jahr} fehlen sie. Bitte nachmelden, falls noch nicht geschehen.`);
  }
  return hinweise;
}
