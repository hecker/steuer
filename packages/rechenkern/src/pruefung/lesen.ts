import { leseZugangsweg } from "../bescheid/lesen.ts";
import type { Zugangsweg } from "../bescheid/format.ts";
import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { type Tag, jahrVon, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import {
  AUSSENPRUEFUNG_AUSSCHLUESSE, type Anfrage, type Aufbewahrungsangabe, type Aussenpruefung, BERICHTIGUNG_AUSSCHLUESSE, BERICHTIGUNG_STEUERN, type Berichtigung, type Berichtigungssteuer,
  PRUEFUNG_AUSSCHLUESSE, PRUEFUNG_FORMAT, type Pruefungsdatei, UNTERLAGEN, type Unterlagenart, VERFAHREN_AUSSCHLUESSE, VERFAHREN_FRAGEN, type Verfahren, type Verfahrensfrage,
} from "./format.ts";

const ABSCHNITTE = ["aufbewahrung", "anfrage", "aussenpruefung", "berichtigung", "verfahren"] as const;
/** § 200a AO gilt für Prüfungsanordnungen, die ab diesem Tag bekannt gegeben wurden (Art. 97 § 37 Abs. 3 EGAO). */
const ANORDNUNG_AB = 2025;

function schliesseAus(l: HoldingLeser, fragen: Readonly<Record<string, string>>): void {
  const a = l.abschnitt("ausschluss");
  for (const [feld, text] of Object.entries(fragen)) if (a.antwort(feld)) a.melde(`Nicht unterstützt: ${text} Hol dir dafür fachliche Hilfe, bevor du etwas an das Finanzamt schickst.`);
  a.unbekannteFelder();
}

/** Muss dastehen. null heißt bewusst: gibt es nicht oder noch nicht. */
function oderNull<T>(l: HoldingLeser, feld: string, lies: () => T): T | null {
  if (!l.hat(feld)) l.melde(`„${feld}“ fehlt. Gibt es dazu nichts, null eintragen.`);
  return l.hat(feld) && l.roh(feld) !== null ? lies() : null;
}

function nichtNach(l: HoldingLeser, feld: string, grenze: Tag, warum: string): Tag {
  const t = l.tag(feld);
  if (t > grenze) l.melde(`„${feld}“ (${tagAlsText(t)}) ${warum}.`);
  return t;
}

const IN_ZUKUNFT = "liegt in der Zukunft";

/** Tag des Briefs und wie er kam. Ein Jahr ohne Regeln zur Bekanntgabe bricht ab. */
function leseBrief(l: HoldingLeser, feld: string, heute: Tag): { vom: Tag; zugang: Zugangsweg } {
  const vom = nichtNach(l, feld, heute, IN_ZUKUNFT);
  const z = l.abschnitt("zugang");
  if (l.fehler.length > 0) throw new SteuernFehler(l.fehler);
  ladeWissen("bescheid", jahrVon(vom));
  const zugang = leseZugangsweg(z, vom);
  if (!zugang) throw new SteuernFehler(l.fehler);
  z.unbekannteFelder();
  return { vom, zugang };
}

function leseAufbewahrung(l: HoldingLeser, heute: Tag): Aufbewahrungsangabe {
  const jetzt = jahrVon(heute);
  const was = l.text("was");
  const art = l.auswahl("art", Object.keys(UNTERLAGEN) as Unterlagenart[]);
  const jahr = l.ganzeZahl("jahr", 1990, jetzt);
  const steuerjahr = oderNull(l, "steuerjahr", () => l.ganzeZahl("steuerjahr", 1990, 2100));
  if (l.hat("steuerjahr") && steuerjahr === null && art !== "handwerker-privat") l.melde("„steuerjahr“ darf nur bei „handwerker-privat“ null sein. Gemeint ist das letzte Steuerjahr, für das die Unterlage wichtig ist.");
  const abgegebenIm = oderNull(l, "abgegebenIm", () => l.ganzeZahl("abgegebenIm", 1990, jetzt));
  if (abgegebenIm !== null && steuerjahr === null) l.melde("„abgegebenIm“ gibt es nur zusammen mit „steuerjahr“.");
  // Umsatzsteuer und Erklärungen nach einer Betriebsaufgabe sind schon im laufenden Jahr möglich.
  if (abgegebenIm !== null && steuerjahr !== null && abgegebenIm < steuerjahr) l.melde("„abgegebenIm“ liegt vor dem „steuerjahr“.");
  return { was, art, jahr, steuerjahr, abgegebenIm, nochOffen: l.antwort("nochOffen") };
}

function leseWunsch(l: HoldingLeser, feld: string): { bis: Tag; grund: string } | null {
  return oderNull(l, feld, () => {
    const a = l.abschnitt(feld);
    const wunsch = { bis: a.tag("bis"), grund: a.text("grund") };
    a.unbekannteFelder();
    return wunsch;
  });
}

function leseAnfrage(l: HoldingLeser, heute: Tag): Anfrage {
  const { vom: schreibenVom, zugang } = leseBrief(l, "schreibenVom", heute);
  const frist = oderNull(l, "frist", (): Tag | { wochen: number } => {
    if (!istObjekt(l.roh("frist"))) return l.tag("frist");
    const f = l.abschnitt("frist");
    const wochen = f.ganzeZahl("wochen", 1, 52);
    f.unbekannteFelder();
    return { wochen };
  });
  if (typeof frist === "string" && frist < schreibenVom) l.melde("„frist“ liegt vor dem Tag des Schreibens.");
  const fragen = l.liste("fragen", (f) => ({
    frage: f.text("frage"),
    antwort: oderNull(f, "antwort", () => f.text("antwort")),
    anlagen: texte(f, "anlagen"),
  }));
  if (fragen.length === 0) l.melde("„fragen“ ist leer. Trag jede Frage aus dem Brief einzeln ein.");
  const a = { betreff: l.text("betreff"), aktenzeichen: oderNull(l, "aktenzeichen", () => l.text("aktenzeichen")), schreibenVom, zugang, frist, fragen, verlaengerung: leseWunsch(l, "verlaengerung") };
  if (typeof frist === "string" && a.verlaengerung && a.verlaengerung.bis <= frist) l.melde("„verlaengerung“: „bis“ muss nach der jetzigen Frist liegen.");
  l.unbekannteFelder();
  return a;
}

function texte(l: HoldingLeser, feld: string): string[] {
  const wert = l.roh(feld);
  if (Array.isArray(wert) && wert.every((t) => typeof t === "string" && t.trim() !== "")) return wert.map((t: string) => t.trim());
  l.melde(`„${feld}“ muss eine Liste mit Texten sein. Gibt es nichts, [] schreiben.`);
  return [];
}

function leseAussenpruefung(l: HoldingLeser, heute: Tag): Aussenpruefung {
  schliesseAus(l, AUSSENPRUEFUNG_AUSSCHLUESSE);
  const vom = l.tag("anordnungVom");
  if (jahrVon(vom) < ANORDNUNG_AB) throw new SteuernFehler([...l.fehler, `aussenpruefung: Prüfungsanordnungen vor ${ANORDNUNG_AB} werden nicht unterstützt. Für sie gelten zum Teil andere Regeln (Art. 97 § 37 EGAO).`]);
  const { zugang } = leseBrief(l, "anordnungVom", heute);
  const beginn = l.tag("beginn");
  if (beginn < vom) l.melde("„beginn“ liegt vor der Prüfungsanordnung.");
  const verschiebung = leseWunsch(l, "verschiebung");
  if (verschiebung && verschiebung.bis <= beginn) l.melde("„verschiebung“: „bis“ muss nach dem angekündigten Beginn liegen.");
  const mitwirkungsverlangen = oderNull(l, "mitwirkungsverlangen", () => {
    const m = l.abschnitt("mitwirkungsverlangen");
    const brief = leseBrief(m, "vom", heute);
    if (brief.vom < vom) m.melde("„vom“ liegt vor der Prüfungsanordnung.");
    const erfuelltAm = oderNull(m, "erfuelltAm", () => nichtNach(m, "erfuelltAm", heute, IN_ZUKUNFT));
    if (erfuelltAm !== null && erfuelltAm < brief.vom) m.melde("„erfuelltAm“ liegt vor dem Verlangen.");
    m.unbekannteFelder();
    return { ...brief, erfuelltAm };
  });
  const a: Aussenpruefung = {
    anordnungVom: vom, zugang, rechtsbehelfsbelehrung: l.antwort("rechtsbehelfsbelehrung"), aktenzeichen: oderNull(l, "aktenzeichen", () => l.text("aktenzeichen")),
    steuern: l.text("steuern"), zeitraum: l.text("zeitraum"), beginn, grossbetrieb: l.antwort("grossbetrieb"), verschiebung, mitwirkungsverlangen,
  };
  l.unbekannteFelder();
  return a;
}

function leseBerichtigung(l: HoldingLeser, heute: Tag): Berichtigung {
  schliesseAus(l, BERICHTIGUNG_AUSSCHLUESSE);
  const jahr = l.ganzeZahl("jahr", 2000, jahrVon(heute));
  const abgegebenAm = nichtNach(l, "abgegebenAm", heute, IN_ZUKUNFT);
  if (jahrVon(abgegebenAm) < jahr) l.melde("„abgegebenAm“ liegt vor dem Steuerjahr.");
  const erkanntAm = nichtNach(l, "erkanntAm", heute, IN_ZUKUNFT);
  if (erkanntAm < abgegebenAm) l.melde("Der Fehler war schon vor der Abgabe bekannt. Dann ist das keine einfache Berichtigung nach § 153 AO, sondern vielleicht eine Selbstanzeige. Hol dir fachliche Hilfe, bevor du etwas an das Finanzamt schickst.");
  const angezeigtAm = oderNull(l, "angezeigtAm", () => nichtNach(l, "angezeigtAm", heute, IN_ZUKUNFT));
  if (angezeigtAm !== null && angezeigtAm < erkanntAm) l.melde("„angezeigtAm“ liegt vor „erkanntAm“.");
  const b: Berichtigung = {
    steuer: l.auswahl("steuer", Object.keys(BERICHTIGUNG_STEUERN) as Berichtigungssteuer[]), jahr, abgegebenAm, abgabepflicht: l.antwort("abgabepflicht"), erkanntAm,
    steuerWar: l.auswahl("steuerWar", ["zu-niedrig", "zu-hoch", "unklar"]), fehlerVon: l.auswahl("fehlerVon", ["erklaerung", "finanzamt"]),
    falsch: l.text("falsch"), richtig: l.text("richtig"), angezeigtAm,
  };
  l.unbekannteFelder();
  return b;
}

function leseVerfahren(l: HoldingLeser): Verfahren {
  schliesseAus(l, VERFAHREN_AUSSCHLUESSE);
  const a = l.abschnitt("antworten");
  const antworten = Object.fromEntries((Object.keys(VERFAHREN_FRAGEN) as Verfahrensfrage[]).map((f) => [f, oderNull(a, f, () => a.text(f))])) as Verfahren["antworten"];
  a.unbekannteFelder();
  const v = {
    gueltigAb: l.tag("gueltigAb"), antworten,
    programme: l.liste("programme", (p) => ({ name: p.text("name"), version: p.text("version"), wofuer: p.text("wofuer") })),
    aenderungen: l.liste("aenderungen", (x) => ({ am: x.tag("am"), was: x.text("was") })),
  };
  l.unbekannteFelder();
  return v;
}

/** Liest und prüft die Prüfungsdatei. Bei jedem Fehler wird abgebrochen. */
export function lesePruefung(json: string, heute: Tag): Pruefungsdatei {
  const daten = leseJson(json);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Prüfungsdatei muss ein JSON-Objekt enthalten.");
  if (daten["format"] !== PRUEFUNG_FORMAT) throw new SteuernFehler(`Prüfungsdatei: Unbekanntes Format „${String(daten["format"])}“. Erwartet wird "format": "${PRUEFUNG_FORMAT}".`);
  const fehler: string[] = [];
  const kopf = new HoldingLeser(daten, "Prüfungsdatei", fehler);
  kopf.roh("format");
  const name = kopf.text("name");
  schliesseAus(kopf, PRUEFUNG_AUSSCHLUESSE);
  if (!ABSCHNITTE.some((a) => kopf.hat(a))) kopf.melde(`Es fehlt ein Abschnitt. Möglich sind: ${ABSCHNITTE.join(", ")}.`);
  const falls = <T>(feld: (typeof ABSCHNITTE)[number], lies: (l: HoldingLeser) => T): T | null => (kopf.hat(feld) ? lies(kopf.abschnitt(feld)) : null);
  const d: Pruefungsdatei = {
    name,
    aufbewahrung: kopf.hat("aufbewahrung") ? kopf.liste("aufbewahrung", (l) => leseAufbewahrung(l, heute)) : [],
    anfrage: falls("anfrage", (l) => leseAnfrage(l, heute)),
    aussenpruefung: falls("aussenpruefung", (l) => leseAussenpruefung(l, heute)),
    berichtigung: falls("berichtigung", (l) => leseBerichtigung(l, heute)),
    verfahren: falls("verfahren", leseVerfahren),
  };
  kopf.unbekannteFelder();
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  return d;
}
