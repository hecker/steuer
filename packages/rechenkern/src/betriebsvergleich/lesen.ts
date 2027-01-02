import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { alsText } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import { PROJEKTARTEN } from "../projektvergleich/format.ts";
import { HOECHSTENS, jahresbetraege, leseHebesatz, leseHolding, leseKrankenkasse, lesePerson, neueFirma, oderNull } from "../projektvergleich/lesen.ts";
import { BETRIEBSVERGLEICH_FORMAT, BETRIEB_AUSSCHLUESSE, type Betriebsvergleichsdatei } from "./format.ts";

export function leseBetriebsvergleich(inhalt: string): Betriebsvergleichsdatei {
  const daten = leseJson(inhalt);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Datei muss ein JSON-Objekt sein.");
  if (daten["format"] !== BETRIEBSVERGLEICH_FORMAT) throw new SteuernFehler(`„format“ muss "${BETRIEBSVERGLEICH_FORMAT}" sein.`);
  const fehler: string[] = [];
  const l = new HoldingLeser(daten, "Datei", fehler);
  l.roh("format");
  const a = l.abschnitt("ausschluss");
  const gruende = Object.entries(BETRIEB_AUSSCHLUESSE).filter(([frage]) => a.antwort(frage)).map(([, text]) => `Nicht unterstützt: ${text}`);
  a.unbekannteFelder();
  const name = l.text("name");
  const startjahr = l.ganzeZahl("startjahr", 2000, 2100);
  if (fehler.length + gruende.length > 0) throw new SteuernFehler([...fehler, ...gruende]);
  ladeWissen("betriebsvergleich", startjahr); // Ein Jahr ohne Regeln bricht hier ab.

  const b = l.abschnitt("betrieb");
  const betrieb = { art: b.auswahl("art", PROJEKTARTEN), hebesatz: leseHebesatz(b, startjahr), gewinne: jahresbetraege(b, "gewinne", null, false), gewinnDavor: b.positiv("gewinnDavor") };
  b.unbekannteFelder();
  if (betrieb.gewinnDavor > HOECHSTENS) b.melde(`„gewinnDavor“ darf höchstens ${alsText(HOECHSTENS)} sein.`);

  const person = lesePerson(l, startjahr, "andereEinkuenfte");
  const krankenkasse = leseKrankenkasse(l, person, startjahr, "andereEinnahmen");
  if (betrieb.gewinne.length > 0 && person.abzuege > person.einkuenfte + Math.min(...betrieb.gewinne, betrieb.gewinnDavor)) l.melde("person: „abzuege“ ist höher als dein ganzes Einkommen in einem der Jahre. Trag höchstens so viel ein, wie heute wirklich abgezogen wird.");

  const bleibtInFirma = l.prozent("bleibtInFirma", 100);
  const g = l.abschnitt("gehalt");
  const gehalt = g.positiv("imJahr");
  const frei = g.antwort("ohneSozialversicherung");
  if (gehalt > HOECHSTENS) g.melde(`„imJahr“ darf höchstens ${alsText(HOECHSTENS)} sein.`);
  if (gehalt > 0 && !frei) g.melde("Nicht unterstützt: Gehalt, auf das Sozialversicherung anfällt oder bei dem es nicht feststeht. Trag 0,00 ein, oder klär es vorher mit der Deutschen Rentenversicherung Bund.");
  g.unbekannteFelder();

  const firma = neueFirma(startjahr)(l.abschnitt("firma"));
  const holding = oderNull(l, "holding", leseHolding(startjahr));
  l.unbekannteFelder();
  if (fehler.length === 0) {
    const noetig = (i: number): number => gehalt + firma.laufendeKosten + (i === 0 ? firma.gruendungskosten : 0);
    const [erstes, ...weitere] = betrieb.gewinne.flatMap((gewinn, i) => (gewinn < noetig(i) ? [i] : []));
    if (erstes !== undefined) fehler.push(`Nicht unterstützt: ${startjahr + erstes} deckt der Gewinn von ${alsText(betrieb.gewinne[erstes]!)} nicht Gehalt und Kosten der Firma von zusammen ${alsText(noetig(erstes))}.${weitere.length > 0 ? ` Dasselbe gilt für ${weitere.map((i) => startjahr + i).join(", ")}.` : ""} Die Firma hätte Verlust. Ein so hohes Gehalt erkennt das Finanzamt oft auch nicht an. Rechne mit weniger Gehalt.`);
  }
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  return { name, startjahr, betrieb, person, krankenkasse, bleibtInFirma, gehalt, firma, holding };
}
