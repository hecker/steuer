import { ANTWORTEN } from "../anteilstausch/format.ts";
import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { jahrVon } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { alsText } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { EIN_PROZENT } from "../holding/format.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import {
  type Firmenverkaufsdatei, type Holdingangaben, type Verkaeuferangaben, VERKAEUFER, VERKAUF_AUSSCHLUESSE, VERKAUF_AUSSCHLUESSE_HOLDING, VERKAUF_AUSSCHLUESSE_PRIVAT, VERKAUF_FORMAT, type Verkaufsangaben,
} from "./format.ts";

const HOECHSTER_HEBESATZ = 2000;

function lesePrivat(l: HoldingLeser, v: Verkaufsangaben, mindestanteil: number): Verkaeuferangaben {
  const p = { hoechsterAnteil: l.prozent("hoechsterAnteil", 100), zusammen: l.antwort("zusammen"), zuVersteuern: l.betrag("zuVersteuern") };
  if (p.zuVersteuern < 0) l.melde("„zuVersteuern“ ist negativ. Ein solcher Verlust mindert die Steuer auf den Verkauf, das wird nicht unterstützt. Trag auch nicht \"0,00\" ein, sonst kommt zu viel Steuer heraus. Bitte an eine Steuerberatung wenden.");
  l.unbekannteFelder();
  // Verkaufter Anteil in Prozent, ohne zu runden: nennbetrag / stammkapital > hoechsterAnteil
  if (l.fehler.length > 0) return p;
  if (BigInt(v.nennbetrag) * BigInt(100 * EIN_PROZENT) > BigInt(p.hoechsterAnteil) * BigInt(v.stammkapital) + BigInt(v.stammkapital)) {
    l.melde("„hoechsterAnteil“ ist kleiner als der verkaufte Anteil. Gemeint ist dein höchster Anteil an der GmbH in den letzten fünf Jahren vor dem Verkauf, in Prozent.");
  } else if (p.hoechsterAnteil < mindestanteil * EIN_PROZENT) {
    l.melde(`Du hattest in den letzten fünf Jahren nie mindestens ${mindestanteil} %. Dann gilt nicht § 17 EStG, sondern die Steuer auf Kapitalerträge (§ 20 Abs. 2 EStG). Das rechnet dieser Befehl nicht.`);
  }
  return p;
}

function leseHoldingangaben(l: HoldingLeser, v: Verkaufsangaben, jahr: number): Holdingangaben {
  const eingebracht = l.auswahl("eingebracht", ANTWORTEN);
  const h = {
    name: l.text("name"),
    hebesatz: l.ganzeZahl("hebesatz", ladeWissen("gewerbesteuer", jahr).wert("mindesthebesatz"), HOECHSTER_HEBESATZ),
    ergebnisKoerperschaftsteuer: l.betrag("ergebnisKoerperschaftsteuer"),
    ergebnisGewerbesteuer: l.betrag("ergebnisGewerbesteuer"),
    verlustvortragKoerperschaftsteuer: l.positiv("verlustvortragKoerperschaftsteuer"),
    verlustvortragGewerbesteuer: l.positiv("verlustvortragGewerbesteuer"),
    eingebracht,
    davonEingebracht: eingebracht === "ja" ? l.groesserNull("davonEingebracht") : 0,
  };
  l.unbekannteFelder();
  if (eingebracht === "unklar") l.melde("Klär zuerst, ob die Holding die Anteile aus einer Einbringung zum Buchwert hat. Dann kann eine Sperrfrist von sieben Jahren laufen, und der Gründer zahlt rückwirkend Steuern (§ 22 Abs. 2 UmwStG). Es steht im Notarvertrag.");
  if (h.davonEingebracht > v.nennbetrag) l.melde(`„davonEingebracht“ ist höher als die verkauften Anteile (${alsText(v.nennbetrag)}).`);
  return h;
}

export function leseFirmenverkauf(inhalt: string): Firmenverkaufsdatei {
  const daten = leseJson(inhalt);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Verkaufsdatei muss ein JSON-Objekt sein.");
  if (daten["format"] !== VERKAUF_FORMAT) throw new SteuernFehler(`Verkaufsdatei: „format“ muss "${VERKAUF_FORMAT}" sein.`);
  const fehler: string[] = [];
  const l = new HoldingLeser(daten, "Verkaufsdatei", fehler);
  l.roh("format");
  const verkaeufer = l.auswahl("verkaeufer", VERKAEUFER);
  const uebergang = l.tag("uebergang");
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  const wissen = ladeWissen("firmenverkauf", jahrVon(uebergang)); // bricht bei einem Jahr ohne Wissen ab

  const v: Verkaufsangaben = {
    gesellschaft: l.text("gesellschaft"),
    stammkapital: l.groesserNull("stammkapital"),
    nennbetrag: l.groesserNull("nennbetrag"),
    uebergang,
    kaufpreis: l.groesserNull("kaufpreis"),
    verkaufskosten: l.positiv("verkaufskosten"),
    anschaffungskosten: l.positiv("anschaffungskosten"),
  };
  if (v.nennbetrag > v.stammkapital) l.melde("„nennbetrag“ ist höher als das Stammkapital.");
  const ergebnis: Firmenverkaufsdatei = verkaeufer === "privat"
    ? { ...v, verkaeufer, privat: lesePrivat(l.abschnitt("privat"), v, wissen.wert("mindestanteil")) }
    : { ...v, verkaeufer, holding: leseHoldingangaben(l.abschnitt("holding"), v, jahrVon(uebergang)) };

  const a = l.abschnitt("ausschluss");
  const fragen = { ...VERKAUF_AUSSCHLUESSE, ...(verkaeufer === "privat" ? VERKAUF_AUSSCHLUESSE_PRIVAT : VERKAUF_AUSSCHLUESSE_HOLDING) };
  for (const [frage, text] of Object.entries(fragen)) if (a.antwort(frage)) fehler.push(`Nicht unterstützt: ${text} Bitte an eine Steuerberatung wenden.`);
  a.unbekannteFelder();
  l.unbekannteFelder();
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  return ergebnis;
}
