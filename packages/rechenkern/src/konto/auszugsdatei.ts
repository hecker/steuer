/** Kontoauszug als JSON: aus einem PDF übertragen oder mit „pnpm abruf“ geholt. Ohne Anfangs- und Endstand gibt es ihn nicht. */
import { leseJson } from "../buchungen/json.ts";
import { Leser, istObjekt } from "../buchungen/lesen.ts";
import { type Tag, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { HOECHSTENS_UMSAETZE, type Kontoauszug, type Umsatzangabe } from "./format.ts";

export const AUSZUG_FORMAT = "kontoauszug/1";
export const HERKUNFT = ["pdf", "qonto", "stripe"] as const;

/** Der Abruf selbst liegt in packages/abruf. Was er nicht kann, steht wie alles andere hier im Rechenkern. */
export const ABRUF_NICHT_UNTERSTUETZT: readonly string[] = [
  "Andere Banken und Zahlungsdienste als Qonto und Stripe",
  "Der laufende Monat. Geholt werden nur ganze, abgelaufene Monate, höchstens 12 auf einmal",
  "Konten und Guthaben in anderer Währung als Euro. Stripe-Rechnungen in Fremdwährung stehen ohne Betrag in der Liste",
  "Notizen aus Qonto. Sie können sich später ändern und stehen deshalb nicht im Auszug",
  "Qonto: mehr als 10.000 Umsätze je Konto und Monat, vorgemerkte und abgelehnte Umsätze, Rechnungen ohne Umsatz und fremde Konten, die Qonto nur anzeigt",
  "Stripe: Aufladung des Guthabens, Mindestguthaben, Stripe Climate und Sofortauszahlungen, die Stripe vorstreckt",
  "Stripe: Plattformen (Connect), Karten (Issuing), Kredite, Rücklagen, einbehaltene Steuer und Gutschriften als eigene Belege",
  "Stripe: Monate mit mehr als 20.000 Zeilen. Zahlung und Gebühr sind je eine Zeile",
  "Die Rechnungen, die Stripe dir über seine Gebühren schreibt. Welche Umsatzsteuer darauf liegt, steht nur dort",
  "Welche Stripe-Rechnung zu welcher Zahlung gehört",
  "An welchem Tag eine Zahlung über Stripe für die Steuer zählt. Die Datei nennt den Tag, an dem Stripe sie angelegt hat",
  "Buchungen anlegen. Der Abruf legt nur Auszüge und Belege ab",
];

const PDF_HINWEIS = "aus einem PDF übertragen. Anfangsstand, Umsätze und Endstand gehen auf. Ob Tage, Namen und Texte stimmen, zeigt das nicht, und zwei Fehler können sich aufheben. Vergleiche die Zeilen mit dem PDF.";

/** IBAN ohne Leerzeichen, damit dasselbe Konto aus CAMT.053 und aus dieser Datei denselben Namen hat. */
const kontoname = (text: string): string => {
  const eng = text.replace(/\s/g, "").toUpperCase();
  return /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(eng) ? eng : text;
};

function leseUmsatz(l: Leser, von: Tag, bis: Tag): Umsatzangabe {
  const gegenkonto = l.textOderNull("gegenkonto");
  const nachbuchung = l.jaNein("nachbuchung", false);
  const u: Umsatzangabe = {
    buchungstag: l.tag("tag"),
    wertstellung: l.hat("wertstellung") ? l.tag("wertstellung") : null,
    betragCent: l.betrag("betrag"),
    name: l.textOderNull("name") ?? "",
    zweck: l.textOderNull("zweck") ?? "",
    gegenkonto: gegenkonto === null ? null : kontoname(gegenkonto),
    storno: l.jaNein("storno", false),
    rueckgabe: l.jaNein("rueckgabe", false),
  };
  if (l.hat("belege")) {
    const belege = l.roh("belege");
    if (!Array.isArray(belege) || !belege.every((b) => typeof b === "string" && b !== "")) l.melde("„belege“ muss eine Liste von Dateinamen sein.");
  }
  if (l.hat("betrag") && u.betragCent === 0) l.melde("Der Betrag ist 0,00. Eine solche Zeile ist kein Umsatz.");
  // Nachbuchungen tragen manchmal einen älteren Tag. Ein späterer ist immer ein Fehler.
  if (u.buchungstag > bis) l.melde(`Der Tag ${tagAlsText(u.buchungstag)} liegt nach dem Ende des Auszugs. Nimm den Buchungstag, nicht den Tag der Abrechnung.`);
  else if (u.buchungstag < von && !nachbuchung) l.melde(`Der Tag ${tagAlsText(u.buchungstag)} liegt vor dem Beginn des Auszugs. Nimm den Buchungstag, nicht den Kauftag. Steht er wirklich so im Auszug, ergänze "nachbuchung": true.`);
  l.unbekannteFelder();
  return u;
}

export function leseAuszugsdatei(json: string, quelle: string): Kontoauszug {
  const daten = leseJson(json);
  if (!istObjekt(daten) || daten["format"] !== AUSZUG_FORMAT) {
    throw new SteuernFehler(`${quelle}: Das ist kein Kontoauszug als JSON. Erwartet wird "format": "${AUSZUG_FORMAT}". Anleitung: docs/auszugsdatei.md`);
  }
  const fehler: string[] = [];
  const l = new Leser(daten, quelle, fehler);
  l.roh("format");
  const herkunft = l.auswahl("herkunft", HERKUNFT);
  const konto = kontoname(l.text("konto"));
  l.auswahl("waehrung", ["EUR"]);
  const nummer = l.hat("nummer") ? l.ganzeZahl("nummer", 1, 99_999) : null;
  const von = l.tag("von");
  const bis = l.tag("bis");
  if (von > bis) l.melde("„von“ liegt nach „bis“.");
  const anfangCent = l.betrag("anfang");
  const endeCent = l.betrag("ende");
  const roh = l.roh("umsaetze");
  const liste = Array.isArray(roh) && roh.every(istObjekt) ? roh : null;
  if (liste === null) l.melde("„umsaetze“ muss eine Liste von Einträgen in geschweiften Klammern sein. Gab es keine, schreib [].");
  else if (liste.length > HOECHSTENS_UMSAETZE) throw new SteuernFehler(`${quelle}: Das sind mehr als ${HOECHSTENS_UMSAETZE} Umsätze. Bitte aufteilen.`);
  const umsaetze = (liste ?? []).map((u, i) => leseUmsatz(new Leser(u, `${quelle}, Umsatz Nr. ${i + 1}`, fehler), von, bis));
  l.unbekannteFelder();
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  return {
    quelle, konto, nummer, von, bis, zeitraumBekannt: true, anfangCent, endeCent, zwischenstand: false, umsaetze,
    hinweise: herkunft === "pdf" ? [`${quelle}: ${PDF_HINWEIS}`] : [],
  };
}
