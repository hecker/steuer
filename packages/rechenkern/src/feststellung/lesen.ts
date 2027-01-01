import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { jahrVon } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import { type Beteiligter, FESTSTELLUNG_ARTEN, FESTSTELLUNG_FORMAT, type FeststellungArt, type Feststellungsangaben, type Feststellungsgewerbesteuer, GEMEINSCHAFTEN, SONDERKOSTEN, type Sonderkostenart, ausschluesse } from "./format.ts";

const GROESSTER_NENNER = 1_000_000_000;
const HOECHSTER_HEBESATZ = 2000;
const KOSTENARTEN = Object.keys(SONDERKOSTEN) as Sonderkostenart[];

/** Ergeben die Anteile zusammen genau ein Ganzes? */
function genauEins(anteile: readonly Beteiligter["anteil"][]): boolean {
  const nenner = anteile.reduce((n, a) => n * BigInt(a.nenner), 1n);
  return anteile.reduce((s, a) => s + (nenner / BigInt(a.nenner)) * BigInt(a.zaehler), 0n) === nenner;
}

function leseIds(l: HoldingLeser, feld: string): string[] {
  const roh = l.roh(feld);
  if (Array.isArray(roh) && roh.every((x): x is string => typeof x === "string" && x.trim() !== "")) return roh.map((x) => x.trim());
  l.melde(`„${feld}“ muss eine Liste mit „id“ aus der Buchungsdatei sein. Gibt es keine, [] schreiben.`);
  return [];
}

function leseBeteiligten(l: HoldingLeser, jahr: number, art: FeststellungArt): Beteiligter {
  const betrieb = art !== "vermietung";
  const name = l.text("name");
  const a = l.abschnitt("anteil");
  const anteil = { zaehler: a.ganzeZahl("zaehler", 1, GROESSTER_NENNER), nenner: a.ganzeZahl("nenner", 1, GROESSTER_NENNER) };
  a.unbekannteFelder();
  if (!betrieb) {
    for (const feld of ["vorabgewinn", "verguetungen", "homeofficeTage"]) {
      if (l.hat(feld)) {
        l.roh(feld);
        l.melde(`„${feld}“ gibt es nur mit einem Betrieb, nicht bei „vermietung“. Lass das Feld weg.`);
      }
    }
  }
  return {
    name, anteil,
    vorabgewinn: betrieb ? l.positiv("vorabgewinn") : 0,
    verguetungen: betrieb ? leseIds(l, "verguetungen") : [],
    eigeneKosten: l.liste("eigeneKosten", (k) => {
      const kosten = { text: k.text("text"), datum: k.tag("datum"), betrag: k.groesserNull("betrag"), art: betrieb ? k.auswahl("art", KOSTENARTEN) : null };
      if (jahrVon(kosten.datum) !== jahr) k.melde(`„datum“ liegt nicht in ${jahr}. Es zählt der Tag der Zahlung.`);
      return kosten;
    }),
    kilometer: l.ganzeZahl("kilometer", 0, 200_000),
    homeofficeTage: betrieb ? l.ganzeZahl("homeofficeTage", 0, 366) : 0,
  };
}

function leseGewerbesteuer(l: HoldingLeser, jahr: number): Feststellungsgewerbesteuer {
  let g: Feststellungsgewerbesteuer;
  if (l.hat("offen")) {
    l.nur("offen", true, "„offen“ geht nur mit true. Sonst weglassen und die Werte oder den Hebesatz eintragen.");
    g = { art: "offen" };
  } else if (l.hat("hebesatz")) {
    l.nur("hinzurechnungenOderKuerzungen", false, "Bei der Gewerbesteuer kommt etwas hinzu oder geht etwas ab, z. B. bei hohen Zinsen und Mieten, eigenen Grundstücken, Spenden oder alten Verlusten. Dann lässt sie sich hier nicht schätzen. Trag „messbetrag“ und „zuZahlen“ aus den Bescheiden der GbR ein. Gibt es noch keine, trag {\"offen\": true} ein und rechne mit dem Befehl „gewerbesteuer“.");
    g = { art: "hebesatz", hebesatz: l.ganzeZahl("hebesatz", ladeWissen("gewerbesteuer", jahr).wert("mindesthebesatz"), HOECHSTER_HEBESATZ) };
  } else {
    g = { art: "bescheid", messbetrag: l.positiv("messbetrag"), zuZahlen: l.positiv("zuZahlen") };
    if (g.messbetrag === 0 && g.zuZahlen > 0) l.melde("„messbetrag“ ist 0,00, „zuZahlen“ nicht. Bitte beide Bescheide prüfen.");
  }
  l.unbekannteFelder();
  return g;
}

/** Liest und prüft die Feststellungsdatei. Bei jedem Fehler wird abgebrochen. */
export function leseFeststellung(inhalt: string): Feststellungsangaben {
  const daten = leseJson(inhalt);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Feststellungsdatei muss ein JSON-Objekt sein.");
  if (daten["format"] !== FESTSTELLUNG_FORMAT) throw new SteuernFehler(`Feststellungsdatei: „format“ muss "${FESTSTELLUNG_FORMAT}" sein.`);
  const fehler: string[] = [];
  const l = new HoldingLeser(daten, "Feststellungsdatei", fehler);
  l.roh("format");
  const jahr = l.ganzeZahl("jahr", 2000, 2100);
  const art = l.auswahl("art", FESTSTELLUNG_ARTEN);
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  ladeWissen("feststellung", jahr); // bricht bei einem Jahr ohne Wissen ab

  const name = l.text("name");
  const gemeinschaft = l.auswahl("gemeinschaft", GEMEINSCHAFTEN);
  if (art !== "vermietung" && gemeinschaft !== "gbr") l.melde("Ein gemeinsamer Betrieb ist „gbr“. „miteigentum“ gibt es nur bei „vermietung“.");
  const beteiligte = l.liste("beteiligte", (b) => leseBeteiligten(b, jahr, art));

  if (art === "vermietung" && l.hat("keineVerguetung")) l.melde("„keineVerguetung“ gibt es nur mit einem Betrieb, nicht bei „vermietung“. Lass das Feld weg.");
  const keineVerguetung = l.hat("keineVerguetung") ? leseIds(l, "keineVerguetung") : [];

  let gewerbesteuer: Feststellungsgewerbesteuer | null = null;
  if (!l.hat("gewerbesteuer")) l.melde("„gewerbesteuer“ fehlt. Ohne Gewerbe null eintragen.");
  else if (l.roh("gewerbesteuer") === null) {
    if (art === "gewerblich") l.melde("Für ein Gewerbe fehlt „gewerbesteuer“: „messbetrag“ und „zuZahlen“ aus den Bescheiden der GbR, der „hebesatz“ der Gemeinde oder {\"offen\": true}.");
  } else if (art === "gewerblich") gewerbesteuer = leseGewerbesteuer(l.abschnitt("gewerbesteuer"), jahr);
  else l.melde("„gewerbesteuer“ gibt es nur bei „gewerblich“. Sonst null eintragen. Gibt es einen Gewerbesteuerbescheid, stimmt „art“ nicht.");

  const paarZusammen = art === "vermietung" ? l.antwort("paarZusammen") : false;
  const a = l.abschnitt("ausschluss");
  for (const [frage, text] of Object.entries(ausschluesse(art))) if (a.antwort(frage)) fehler.push(`Nicht unterstützt: ${text} Bitte an eine Steuerberatung wenden.`);
  a.unbekannteFelder();
  l.unbekannteFelder();

  if (beteiligte.length < 2) fehler.push("„beteiligte“ braucht mindestens zwei Personen. Gehört alles einer Person, ist keine Feststellung nötig.");
  if (new Set(beteiligte.map((b) => b.name)).size !== beteiligte.length) fehler.push("„beteiligte“: Ein Name steht mehrfach da. Jede Person braucht genau einen Eintrag.");
  if (fehler.length === 0 && !genauEins(beteiligte.map((b) => b.anteil))) fehler.push("Die Anteile ergeben zusammen nicht genau ein Ganzes. Trag sie als Bruch ein, z. B. 1 und 3 für ein Drittel, nicht 33 und 100.");
  if (paarZusammen && beteiligte.length !== 2) fehler.push("„paarZusammen“ geht nur mit genau zwei Beteiligten.");
  const ids = beteiligte.flatMap((b) => b.verguetungen);
  for (const id of new Set(ids.filter((x, i) => ids.indexOf(x) !== i))) fehler.push(`„verguetungen“: Die Buchung „${id}“ steht mehrfach da. Sie gehört zu genau einer Person.`);
  for (const id of new Set(keineVerguetung)) if (ids.includes(id)) fehler.push(`Die Buchung „${id}“ steht unter „verguetungen“ und unter „keineVerguetung“. Nur eines kann stimmen.`);
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  return { jahr, name, art, gemeinschaft, beteiligte, keineVerguetung, gewerbesteuer, paarZusammen };
}
