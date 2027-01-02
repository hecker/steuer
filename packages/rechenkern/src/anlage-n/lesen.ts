import { leseZeitspanne as leseTagesspanne } from "../arbeitszimmer/lesen.ts";
import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { jahrVon, tag, tageZwischen } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, prozent } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import {
  ANLAGE_N_AUSSCHLUESSE, ANLAGE_N_FORMAT, ARBEITSMITTEL_ABZUG, type AnlageNAngaben, type Arbeitsmittel, FAHRZEUGE, type Kostenbeleg, type Lohnsteuerbescheinigung, MAHLZEITEN, REISETAGE, type Reise, type Versorgungsbezug,
} from "./format.ts";

const MINDESTANTEIL = 10;
/** Auf Rechnungen mit mehreren Posten ist die Umsatzsteuer je Posten gerundet. */
const RUNDUNG_CENT = 5;

const beleg = (l: HoldingLeser): Kostenbeleg => ({ name: l.text("name"), betrag: l.groesserNull("betrag") });

function leseArbeitsmittel(l: HoldingLeser, jahr: number, gwgGrenze: Cent, steuersatz: number): Arbeitsmittel {
  const a: Arbeitsmittel = {
    name: l.text("name"), datum: l.tag("datum"), preis: l.groesserNull("preis"), preisNetto: l.betragOderNull("preisNetto"),
    beruflich: l.ganzeZahl("beruflich", 1, 100), abzug: l.auswahl("abzug", ARBEITSMITTEL_ABZUG), nutzungsdauer: l.hat("nutzungsdauer") ? l.ganzeZahl("nutzungsdauer", 1, 50) : null,
  };
  const gekauft = jahrVon(a.datum);
  if (gekauft > jahr) l.melde(`Der Kauf liegt nach ${jahr}.`);
  if (a.beruflich < MINDESTANTEIL) l.melde("Weniger als 10 % berufliche Nutzung: Ob dann etwas abziehbar ist, ist offen. Bitte weglassen oder klären.");
  if (a.abzug !== "verteilen" && gekauft < jahr) l.melde(`„${a.abzug}“ zählt nur im Jahr des Kaufs, das war ${gekauft}.`);
  if (a.abzug === "verteilen" && a.nutzungsdauer === null) l.melde("„nutzungsdauer“ fehlt: Jahre laut amtlicher AfA-Tabelle.");
  if (a.abzug !== "verteilen" && a.nutzungsdauer !== null) l.melde("„nutzungsdauer“ gibt es nur bei „verteilen“.");
  if (a.abzug === "sofort") {
    // Ohne Umsatzsteuer ist der Preis nie höher als mit (§ 6 Abs. 2 Satz 1 EStG). Bis zur Grenze reicht deshalb der volle Preis.
    if (a.preisNetto === null && a.preis > gwgGrenze) l.melde(`„preisNetto“ fehlt: der Preis ohne Umsatzsteuer. Der Preis mit Umsatzsteuer liegt über ${alsText(gwgGrenze)}, deshalb hängt daran, ob der volle Abzug erlaubt ist.`);
    else if (a.preisNetto !== null && a.preisNetto > gwgGrenze) l.melde(`Der Preis ohne Umsatzsteuer liegt über ${alsText(gwgGrenze)}. Dann „verteilen“ mit „nutzungsdauer“ nehmen, bei Computern und Software „digital“.`);
  }
  if (a.preisNetto !== null && a.preisNetto > a.preis) l.melde("„preisNetto“ ist höher als „preis“.");
  else if (a.preisNetto !== null && a.preis > a.preisNetto + prozent(a.preisNetto, steuersatz) + RUNDUNG_CENT) {
    l.melde(`„preisNetto“ ist zu niedrig für „preis“: Mit ${steuersatz} % Umsatzsteuer werden aus ${alsText(a.preisNetto)} höchstens ${alsText(a.preisNetto + prozent(a.preisNetto, steuersatz))}, bei „preis“ steht ${alsText(a.preis)}. Vergleich beide mit der Rechnung. Stimmen sie, weil ein anderer Staat eine höhere Umsatzsteuer hat, lass „preisNetto“ weg. Über ${alsText(gwgGrenze)} geht dann nur „verteilen“, bei Computern und Software „digital“.`);
  }
  return a;
}

function leseReise(l: HoldingLeser): Reise {
  const r: Reise = {
    name: l.text("name"), fahrzeug: l.auswahl("fahrzeug", FAHRZEUGE), kilometer: l.ganzeZahl("kilometer", 0, 200_000),
    fahrkarten: l.positiv("fahrkarten"), uebernachtung: l.positiv("uebernachtung"), nebenkosten: l.positiv("nebenkosten"),
    tage: l.liste("tage", (t) => {
      const art = t.auswahl("art", REISETAGE);
      const roh = t.roh("mahlzeiten");
      const mahlzeiten = MAHLZEITEN.filter((m) => Array.isArray(roh) && roh.includes(m));
      if (!Array.isArray(roh) || roh.length !== mahlzeiten.length) t.melde(`„mahlzeiten“ muss eine Liste sein, jede höchstens einmal. Erlaubt: ${MAHLZEITEN.join(", ")}. Hat der Arbeitgeber nichts gestellt, [] schreiben.`);
      return { art, mahlzeiten };
    }),
    ersetztReisekosten: l.positiv("ersetztReisekosten"), ersetztVerpflegung: l.positiv("ersetztVerpflegung"),
  };
  if (r.fahrzeug === "keines" && r.kilometer > 0) l.melde("„kilometer“ gibt es nur mit eigenem Fahrzeug. Mit Firmenwagen entstehen dir keine Fahrtkosten.");
  return r;
}

function leseVersorgung(kopf: HoldingLeser, jahr: number): Versorgungsbezug | null {
  if (!kopf.hat("versorgung") || kopf.roh("versorgung") === null) return null;
  const l = kopf.abschnitt("versorgung");
  const v = {
    betrag: l.groesserNull("betrag"), bemessungsgrundlage: l.groesserNull("bemessungsgrundlage"), jahr: l.ganzeZahl("jahr", 1950, jahr),
    ersterMonat: l.hat("ersterMonat") ? l.ganzeZahl("ersterMonat", 1, 12) : 1, letzterMonat: l.hat("letzterMonat") ? l.ganzeZahl("letzterMonat", 1, 12) : 12,
  };
  if (l.hat("ersterMonat") !== l.hat("letzterMonat")) l.melde("„ersterMonat“ und „letzterMonat“ gehören zusammen (Nr. 31). Steht dort nichts, beide weglassen.");
  if (v.letzterMonat < v.ersterMonat) l.melde("„letzterMonat“ liegt vor „ersterMonat“.");
  if (v.jahr === jahr && !l.hat("ersterMonat")) l.melde(`Die Zahlung begann erst ${jahr}. Trag „ersterMonat“ und „letzterMonat“ aus Nr. 31 ein. Wurde das ganze Jahr gezahlt, 1 und 12.`);
  l.unbekannteFelder();
  return v;
}

function leseBescheinigung(l: HoldingLeser, jahr: number): Lohnsteuerbescheinigung {
  const b: Lohnsteuerbescheinigung = {
    arbeitgeber: l.text("arbeitgeber"), steuerklasse: l.ganzeZahl("steuerklasse", 1, 6),
    bruttoarbeitslohn: l.positiv("bruttoarbeitslohn"), lohnsteuer: l.positiv("lohnsteuer"), solidaritaetszuschlag: l.positiv("solidaritaetszuschlag"), kirchensteuer: l.positiv("kirchensteuer"),
    lohnersatz: l.positiv("lohnersatz"), fahrtkostenSteuerfrei: l.positiv("fahrtkostenSteuerfrei"), fahrtkostenPauschal: l.positiv("fahrtkostenPauschal"), versorgung: leseVersorgung(l, jahr),
  };
  if (b.versorgung && b.versorgung.betrag > b.bruttoarbeitslohn) l.melde("„versorgung“: Der Betrag (Nr. 8) ist höher als der Bruttoarbeitslohn (Nr. 3). Er ist darin enthalten.");
  return b;
}

export function leseAnlageN(json: string): AnlageNAngaben {
  const roh = leseJson(json);
  if (!istObjekt(roh)) throw new SteuernFehler("Die Datei muss ein JSON-Objekt enthalten.");
  if (roh["format"] !== ANLAGE_N_FORMAT) throw new SteuernFehler(`Unbekanntes Format. Erwartet wird "format": "${ANLAGE_N_FORMAT}".`);
  const fehler: string[] = [];
  const kopf = new HoldingLeser(roh, "Anlage N", fehler);
  kopf.roh("format");
  const jahr = roh["jahr"];
  kopf.roh("jahr");
  if (typeof jahr !== "number") throw new SteuernFehler("„jahr“ fehlt oder ist keine Zahl.");
  const w = ladeWissen("anlage-n", jahr);
  const jahrestage = tageZwischen(tag(jahr, 1, 1), tag(jahr + 1, 1, 1));

  const ausschluss = kopf.abschnitt("ausschluss");
  for (const [feld, text] of Object.entries(ANLAGE_N_AUSSCHLUESSE)) {
    if (ausschluss.antwort(feld)) ausschluss.melde(`„${feld}“: ${text} Das wird nicht unterstützt. Bitte an eine Steuerberatung oder einen Lohnsteuerhilfeverein wenden.`);
  }
  ausschluss.unbekannteFelder();

  const heim = kopf.abschnitt("homeoffice");
  const homeoffice = { tageOhneBetrieb: heim.ganzeZahl("tageOhneBetrieb", 0, jahrestage), tageOhneAnderenArbeitsplatz: heim.ganzeZahl("tageOhneAnderenArbeitsplatz", 0, jahrestage), tageAndereTaetigkeit: heim.hat("tageAndereTaetigkeit") ? heim.ganzeZahl("tageAndereTaetigkeit", 0, jahrestage) : 0, zeitraum: leseTagesspanne(heim, "zeitraum") };
  if (homeoffice.zeitraum && (jahrVon(homeoffice.zeitraum.von) !== jahr || jahrVon(homeoffice.zeitraum.bis) !== jahr)) heim.melde(`„zeitraum“ muss in ${jahr} liegen.`);
  else if (homeoffice.zeitraum && homeoffice.tageOhneBetrieb + homeoffice.tageOhneAnderenArbeitsplatz > tageZwischen(homeoffice.zeitraum.von, homeoffice.zeitraum.bis) + 1) heim.melde("Die Tage passen nicht in „zeitraum“.");
  heim.unbekannteFelder();

  const angaben: AnlageNAngaben = {
    jahr,
    name: kopf.text("name"),
    lohnsteuerbescheinigungen: kopf.liste("lohnsteuerbescheinigungen", (l) => leseBescheinigung(l, jahr)),
    arbeitswege: kopf.liste("arbeitswege", (l) => {
      const a = { name: l.text("name"), tage: l.ganzeZahl("tage", 1, jahrestage), kilometer: l.ganzeZahl("kilometer", 0, 1000), davonAuto: l.ganzeZahl("davonAuto", 0, 1000), kostenOeffentliche: l.positiv("kostenOeffentliche") };
      if (a.davonAuto > a.kilometer) l.melde("„davonAuto“ ist höher als „kilometer“.");
      if (a.davonAuto === a.kilometer && a.kostenOeffentliche > 0) l.melde("„kostenOeffentliche“ passt nicht: Der ganze Weg ist mit dem Auto angegeben.");
      return a;
    }),
    homeoffice,
    arbeitsmittel: kopf.liste("arbeitsmittel", (l) => leseArbeitsmittel(l, jahr, w.wert("gwgGrenzeNetto"), ladeWissen("umsatzsteuer", jahr).wert("steuersatzRegel"))),
    telefon: kopf.liste("telefon", (l) => ({ monat: l.ganzeZahl("monat", 1, 12), betrag: l.groesserNull("betrag"), ersetzt: l.positiv("ersetzt") })),
    fortbildungen: kopf.liste("fortbildungen", beleg),
    gewerkschaft: kopf.positiv("gewerkschaft"),
    berufsverbaende: kopf.liste("berufsverbaende", beleg),
    reisen: kopf.liste("reisen", leseReise),
    weitere: kopf.liste("weitere", beleg),
    versorgungWerbungskosten: kopf.hat("versorgungWerbungskosten") ? kopf.positiv("versorgungWerbungskosten") : 0,
    versorgungGewerkschaft: kopf.hat("versorgungGewerkschaft") ? kopf.positiv("versorgungGewerkschaft") : 0,
  };
  kopf.unbekannteFelder();

  if (angaben.lohnsteuerbescheinigungen.length === 0) fehler.push("Anlage N: Es fehlt eine Lohnsteuerbescheinigung.");
  if (angaben.versorgungWerbungskosten + angaben.versorgungGewerkschaft > 0 && angaben.lohnsteuerbescheinigungen.every((b) => b.versorgung === null)) fehler.push("„versorgungWerbungskosten“ und „versorgungGewerkschaft“ gibt es nur mit „versorgung“ in einer Lohnsteuerbescheinigung.");
  const monate = angaben.telefon.map((t) => t.monat);
  if (new Set(monate).size !== monate.length) fehler.push("telefon: Ein Monat steht mehrfach in der Liste. Die Grenze gilt je Monat, bitte die Rechnungen des Monats zusammenzählen.");
  for (const name of new Set(angaben.arbeitswege.map((a) => a.name))) {
    const tage = angaben.arbeitswege.filter((a) => a.name === name).reduce((s, a) => s + a.tage, 0);
    if (tage + homeoffice.tageOhneBetrieb > jahrestage) fehler.push(`arbeitswege, ${name}: ${tage} Tage im Betrieb und ${homeoffice.tageOhneBetrieb} Tage „tageOhneBetrieb“ sind mehr, als das Jahr hat.`);
  }
  if (homeoffice.tageOhneBetrieb + homeoffice.tageOhneAnderenArbeitsplatz + homeoffice.tageAndereTaetigkeit > jahrestage) fehler.push("homeoffice: Die Tage sind zusammen mehr, als das Jahr hat. Jeder Tag zählt nur einmal.");
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  return angaben;
}
