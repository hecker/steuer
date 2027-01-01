import type { Antwort } from "../anteilstausch/format.ts";
import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import { type Beteiligungsdatei, FORTFUEHRUNG, type Fortfuehrung, type Inhaber, type Steuerpaar, type Verlustangaben, WECHSEL_ANTWORTEN, WECHSEL_AUSSCHLUESSE, WECHSEL_FORMAT, type Wechselschritt } from "./format.ts";

const inhaber = (l: HoldingLeser): Inhaber => ({ name: l.text("name"), nennbetrag: l.groesserNull("nennbetrag") });

function leseSchritt(l: HoldingLeser): Wechselschritt {
  const art = l.auswahl("art", ["verkauf", "kapitalerhoehung"]);
  const am = l.tag("am");
  if (art === "verkauf") return { art, am, von: l.text("von"), an: l.text("an"), nennbetrag: l.groesserNull("nennbetrag") };
  const neueAnteile = l.liste("neueAnteile", inhaber);
  if (neueAnteile.length === 0) l.melde("„neueAnteile“ ist leer. Trag ein, wer welche neuen Anteile bekommt.");
  return { art, am, neueAnteile };
}

function leseVerluste(l: HoldingLeser): Verlustangaben {
  const paar = (feld: string, negativ: boolean): Steuerpaar => {
    const a = l.abschnitt(feld);
    const lies = (name: string) => (negativ ? a.betrag(name) : a.positiv(name));
    const p = { koerperschaftsteuer: lies("koerperschaftsteuer"), gewerbesteuer: lies("gewerbesteuer") };
    a.unbekannteFelder();
    return p;
  };
  const oderNull = <T>(feld: string, was: string, lies: (a: HoldingLeser) => T): T | null => {
    if (!l.hat(feld)) l.melde(`„${feld}“ fehlt. ${was}`);
    if (!l.hat(feld) || l.roh(feld) === null) return null;
    const a = l.abschnitt(feld);
    const ergebnis = lies(a);
    a.unbekannteFelder();
    return ergebnis;
  };
  const v: Verlustangaben = {
    endeJahr: l.ganzeZahl("endeJahr", 2000, 2100),
    vortrag: paar("vortrag", false),
    bisZumWechsel: paar("bisZumWechsel", true),
    reserven: oderNull("reserven", "Kennst du den Wert der GmbH nicht, null eintragen.", (a) => {
      const r = { wertAllerAnteile: a.positiv("wertAllerAnteile"), eigenkapital: a.betrag("eigenkapital") };
      a.nur("ohneBeteiligungenUndAusland", true, "Gehören der GmbH Anteile an anderen Firmen oder Vermögen im Ausland, zählt deren Wertzuwachs nicht mit (BMF-Schreiben vom 28.11.2017, Rn. 51 und 52). Das wird nicht unterstützt. Trag bei „reserven“ null ein.");
      if (r.eigenkapital < 0) a.melde("Bei negativem Eigenkapital reicht der Preis der Anteile nicht, dann ist eine Bewertung der Firma nötig (§ 8c Abs. 1 Satz 7 KStG). Das wird nicht unterstützt. Trag bei „reserven“ null ein.");
      return r;
    }),
    fortfuehrung: oderNull("fortfuehrung", "Willst du den Antrag nach § 8d KStG nicht prüfen, null eintragen.", (a) =>
      Object.fromEntries(Object.keys(FORTFUEHRUNG).map((frage) => [frage, a.auswahl<Antwort>(frage, WECHSEL_ANTWORTEN)])) as Fortfuehrung),
  };
  l.unbekannteFelder();
  return v;
}

/** Angaben, die zusammen nicht stimmen können */
function widersprueche(b: Beteiligungsdatei): string[] {
  const fehler: string[] = [];
  const namen = new Set(b.anfang.gesellschafter.map((g) => g.name));
  if (namen.size < b.anfang.gesellschafter.length) fehler.push("„anfang“: Ein Name steht doppelt da. Bitte je Gesellschafter einen Eintrag mit dem ganzen Nennbetrag.");
  if (b.anfang.am < b.gruendung) fehler.push("„anfang“ liegt vor der Gründung.");
  const bestand = new Map(b.anfang.gesellschafter.map((g) => [g.name, g.nennbetrag]));
  let vorher = b.anfang.am;
  for (const s of b.schritte) {
    const ort = `Schritt „${s.art}“ am ${tagAlsText(s.am)}`;
    if (s.am < vorher) fehler.push(`${ort}: Die Schritte müssen nach Datum sortiert sein und nach „anfang“ liegen.`);
    vorher = s.am;
    if (s.art === "verkauf") {
      if (s.von === s.an) fehler.push(`${ort}: „von“ und „an“ sind gleich.`);
      const hat = bestand.get(s.von) ?? 0;
      if (hat < s.nennbetrag) fehler.push(`${ort}: „${s.von}“ hat an diesem Tag nicht so viele Anteile. Prüf Namen und Nennbetrag.`);
      bestand.set(s.von, hat - s.nennbetrag);
      bestand.set(s.an, (bestand.get(s.an) ?? 0) + s.nennbetrag);
      namen.add(s.an);
    } else {
      if (new Set(s.neueAnteile.map((n) => n.name)).size < s.neueAnteile.length) fehler.push(`${ort}: Ein Name steht doppelt da.`);
      for (const n of s.neueAnteile) {
        bestand.set(n.name, (bestand.get(n.name) ?? 0) + n.nennbetrag);
        namen.add(n.name);
      }
    }
  }
  const inKreisen = b.kreise.flat();
  for (const name of new Set(inKreisen)) if (!namen.has(name)) fehler.push(`„kreise“: „${name}“ kommt sonst nicht vor. Die Namen müssen genau gleich geschrieben sein.`);
  if (new Set(inKreisen).size < inKreisen.length) fehler.push("„kreise“: Ein Name steht in mehreren Kreisen oder doppelt. Gehören alle zusammen, bilden sie einen Kreis.");
  if (b.kreise.some((k) => k.length < 2)) fehler.push("„kreise“: Ein Kreis braucht mindestens zwei Namen.");
  return fehler;
}

export function leseBeteiligungen(inhalt: string): Beteiligungsdatei {
  const daten = leseJson(inhalt);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Beteiligungsdatei muss ein JSON-Objekt sein.");
  if (daten["format"] !== WECHSEL_FORMAT) throw new SteuernFehler(`Beteiligungsdatei: „format“ muss "${WECHSEL_FORMAT}" sein.`);
  const fehler: string[] = [];
  const l = new HoldingLeser(daten, "Beteiligungsdatei", fehler);
  l.roh("format");
  const kopf = { gesellschaft: l.text("gesellschaft"), gruendung: l.tag("gruendung") };
  const a = l.abschnitt("anfang");
  const anfang = { am: a.tag("am"), gesellschafter: a.liste("gesellschafter", inhaber) };
  a.unbekannteFelder();
  const schritte = l.liste("schritte", leseSchritt);
  if (schritte.length === 0) l.melde("„schritte“ ist leer. Trag mindestens einen Verkauf oder eine Kapitalerhöhung ein, auch eine geplante.");
  const roh = l.roh("kreise");
  const kreise = Array.isArray(roh) && roh.every((k) => Array.isArray(k) && k.every((n) => typeof n === "string")) ? (roh as string[][]).map((k) => k.map((n) => n.trim())) : null;
  if (!kreise) l.melde("„kreise“ muss eine Liste von Namenslisten sein, z. B. [[\"Anna\", \"Ben\"]]. Gibt es keine, [] eintragen.");
  const weitereAbsprachen = l.auswahl("weitereAbsprachen", WECHSEL_ANTWORTEN);
  if (weitereAbsprachen === "ja") l.melde("„weitereAbsprachen“ ist \"ja\". Trag diese Personen bei „kreise“ ein und antworte dann mit \"nein\".");
  if (!l.hat("verluste")) l.melde("„verluste“ fehlt. Hat die GmbH keine Verluste oder willst du nur die Anteile sehen, null eintragen.");
  const verluste = l.roh("verluste") === null || !l.hat("verluste") ? null : leseVerluste(l.abschnitt("verluste"));
  const x = l.abschnitt("ausschluss");
  for (const [frage, text] of Object.entries(WECHSEL_AUSSCHLUESSE)) if (x.antwort(frage)) fehler.push(`Nicht unterstützt: ${text} Bitte an eine Steuerberatung wenden.`);
  x.unbekannteFelder();
  l.unbekannteFelder();
  const b: Beteiligungsdatei = { ...kopf, anfang, schritte, kreise: kreise ?? [], weitereAbsprachen, verluste };
  if (fehler.length === 0) fehler.push(...widersprueche(b));
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  return b;
}
