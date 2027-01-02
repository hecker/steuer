import { HOECHSTE_ANLAGE, HOECHSTE_RENDITE, entwicklung } from "../aktienvergleich/lesen.ts";
import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { jahrVon, tag } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { alsText, anteil, summe } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { EIN_PROZENT } from "../holding/format.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import { KUERZUNG_FRAGEN, type Kuerzungsfrage } from "../immobilienvergleich/format.ts";
import { steuersatz } from "../immobilienvergleich/lesen.ts";
import { FEWO_UMSATZSTEUER, GEWERBE_MERKMALE, GEWINNABSICHT, type GewerbeMerkmal, MERKMAL_ANTWORTEN } from "../vermietung/ferienwohnung-format.ts";
import { leseNutzung } from "../vermietung/ferienwohnung-lesen.ts";
import {
  AUSGANGSLAGEN, AUSZAHLUNGEN, EINORDNUNGEN, ERWERBE, FERIENWOHNUNGSVERGLEICH_FORMAT, FEWO_VERGLEICH_AUSSCHLUESSE, type Ferienwohnungsvergleichsdatei, type FewoVergleichAusschluss, type Firmenangaben, type NettoUndSteuer, UEBERTRAGUNGSARTEN, type Vergleichsperson,
} from "./format.ts";

type Datei = Ferienwohnungsvergleichsdatei;
const GANZ = 100 * EIN_PROZENT;
/** Das neueste Jahr im Wissen zur Vermietung. Die Regeln zur eigenen Nutzung hängen nicht am Jahr. */
export const VERMIETUNG_STAND = 2026;
export const HOECHSTE_JAHRE = 40;

function hoechstens(l: HoldingLeser, feld: string, cent: number): number {
  if (cent > HOECHSTE_ANLAGE) l.melde(`„${feld}“ darf höchstens ${alsText(HOECHSTE_ANLAGE)} sein.`);
  return cent;
}

function nettoUndSteuer(l: HoldingLeser, regelsatz: number): NettoUndSteuer {
  const x = { netto: hoechstens(l, "netto", l.positiv("netto")), umsatzsteuer: l.positiv("umsatzsteuer") };
  if (x.umsatzsteuer > anteil(x.netto, regelsatz, 100) + 1) l.melde(`„umsatzsteuer“ ist höher als ${regelsatz} % von „netto“.`);
  return x;
}

function gebaeudeanteil(l: HoldingLeser): number {
  const a = l.prozent("gebaeudeanteil", 100);
  if (a === 0 || a === GANZ) l.melde("„gebaeudeanteil“ muss zwischen 0 und 100 liegen. Zu jeder Wohnung gehört auch ein Anteil am Boden, und der ist nicht abschreibbar.");
  return a;
}

function grunderwerbsteuersatz(l: HoldingLeser): number {
  const satz = steuersatz(l, "grunderwerbsteuersatz", 10);
  if (satz === 0) l.melde("„grunderwerbsteuersatz“ muss größer als 0 sein. Den Satz bestimmt das Bundesland.");
  return satz;
}

function leseLage(l: HoldingLeser, startjahr: number): Datei["lage"] {
  const art = l.auswahl("ausgangslage", AUSGANGSLAGEN);
  const [passend, anderer] = art === "kauf" ? ["kauf", "bestand"] as const : ["bestand", "kauf"] as const;
  if (l.hat(anderer)) l.melde(`„ausgangslage“ ist „${art}“. Dann gehört der Abschnitt „${anderer}“ nicht in die Datei.`);
  const a = l.abschnitt(passend);
  const zumBeginn = (x: HoldingLeser, vertrag: string): void => {
    // Gerechnet wird ab dem 1. Januar, für die Fristen zählt aber der Vertrag.
    if (vertrag < tag(startjahr - 1, 1, 1) || vertrag > tag(startjahr, 1, 1)) x.melde(`„vertrag“ muss zwischen dem 01.01.${startjahr - 1} und dem 01.01.${startjahr} liegen. Die Wohnung geht in der Rechnung am 01.01.${startjahr} über.`);
  };
  let lage: Datei["lage"];
  if (art === "kauf") {
    lage = { art, kaufpreis: hoechstens(a, "kaufpreis", a.groesserNull("kaufpreis")), vertrag: a.tag("vertrag"), nebenkosten: a.positiv("nebenkosten"), grunderwerbsteuersatz: grunderwerbsteuersatz(a), gebaeudeanteil: gebaeudeanteil(a) };
    zumBeginn(a, lage.vertrag);
  } else {
    const werte = {
      erwerb: a.auswahl("erwerb", ERWERBE), vertrag: a.tag("vertrag"), anschaffungskosten: hoechstens(a, "anschaffungskosten", a.groesserNull("anschaffungskosten")), gebaeudekosten: a.groesserNull("gebaeudekosten"),
      bisherAbgeschrieben: a.positiv("bisherAbgeschrieben"), davonAbgezogen: a.positiv("davonAbgezogen"), marktwert: hoechstens(a, "marktwert", a.groesserNull("marktwert")), gebaeudeanteil: gebaeudeanteil(a),
    };
    if (werte.vertrag >= tag(startjahr, 1, 1)) a.melde(`„vertrag“ ist der Tag, an dem du die Wohnung gekauft hast, bei Schenkung oder Erbschaft der letzte Kauf davor. Er muss vor dem 01.01.${startjahr} liegen.`);
    if (werte.gebaeudekosten >= werte.anschaffungskosten) a.melde("„gebaeudekosten“ muss kleiner als „anschaffungskosten“ sein. Der Rest ist der Boden.");
    if (werte.bisherAbgeschrieben > werte.gebaeudekosten) a.melde("„bisherAbgeschrieben“ ist höher als „gebaeudekosten“.");
    if (werte.davonAbgezogen > werte.bisherAbgeschrieben) a.melde("„davonAbgezogen“ ist höher als „bisherAbgeschrieben“.");
    if (!a.hat("grundbesitzwert")) a.melde("„grundbesitzwert“ fehlt: amtlicher Wert der Wohnung, oder null, wenn er nicht bekannt ist.");
    const grundbesitzwert = a.roh("grundbesitzwert") === null ? null : a.groesserNull("grundbesitzwert");
    const u = a.abschnitt("uebertragung");
    const uebertragung = { art: u.auswahl("art", UEBERTRAGUNGSARTEN), vertrag: u.tag("vertrag"), grunderwerbsteuersatz: grunderwerbsteuersatz(u), nebenkosten: u.positiv("nebenkosten"), kreditkosten: u.positiv("kreditkosten") };
    zumBeginn(u, uebertragung.vertrag);
    if (uebertragung.vertrag < werte.vertrag) u.melde("„vertrag“ liegt vor dem Kauf der Wohnung.");
    u.unbekannteFelder();
    lage = { art, ...werte, grundbesitzwert, uebertragung };
  }
  a.unbekannteFelder();
  return lage;
}

function leseEinordnung(l: HoldingLeser, mindesthebesatz: number): Datei["gewerbe"] {
  const e = l.abschnitt("einordnung");
  const art = e.auswahl("art", EINORDNUNGEN);
  let gewerbe: Datei["gewerbe"] = null;
  if (art === "gewerbe") gewerbe = { hebesatz: e.ganzeZahl("hebesatz", mindesthebesatz, 1000) };
  else {
    const m = e.abschnitt("merkmale");
    const antworten = (Object.keys(GEWERBE_MERKMALE) as GewerbeMerkmal[]).map((k) => [k, m.auswahl(k, MERKMAL_ANTWORTEN)] as const);
    for (const [k, x] of antworten) {
      if (x === "ja" || x === "unklar") m.melde(`„${k}“: ${GEWERBE_MERKMALE[k]} Das kann ein Gewerbe sein (H 15.7 (2) EStH). Das Programm entscheidet das nicht. Lass die Einordnung klären. Willst du vorher sehen, was sie ausmacht, rechne eine zweite Datei mit „art“: "gewerbe".`);
    }
    m.unbekannteFelder();
  }
  e.unbekannteFelder();
  return gewerbe;
}

function lesePersonen(l: HoldingLeser, lage: Datei["lage"]["art"], hoechststeuersatz: number, pauschbetrag: number): Vergleichsperson[] {
  const personen = l.liste("personen", (p): Vergleichsperson => {
    const a = p.abschnitt("anteile", "personen, anteile");
    const person = {
      name: p.text("name"), anteile: { privat: a.prozent("privat", 100), gbr: a.prozent("gbr", 100), firma: a.prozent("firma", 100) },
      steuersatz: steuersatz(p, "steuersatz", 100), steuersatzVerkauf: steuersatz(p, "steuersatzVerkauf", 100), steuersatzAusschuettung: steuersatz(p, "steuersatzAusschuettung", 100),
      steuersatzWechsel: lage === "bestand" ? steuersatz(p, "steuersatzWechsel", 100) : null,
      solidaritaetszuschlag: p.antwort("solidaritaetszuschlag"), freierPauschbetrag: p.positiv("freierPauschbetrag"),
    };
    a.unbekannteFelder();
    if (lage === "kauf" && p.hat("steuersatzWechsel")) p.melde("„steuersatzWechsel“ gehört nur in die Datei, wenn die Wohnung schon euch gehört. Beim Kauf gibt es keinen Wechsel.");
    for (const feld of ["steuersatz", "steuersatzVerkauf", "steuersatzAusschuettung", "steuersatzWechsel"] as const) {
      if ((person[feld] ?? 0) > hoechststeuersatz * EIN_PROZENT) p.melde(`„${feld}“ liegt über ${hoechststeuersatz} %, dem höchsten Satz der Einkommensteuer nach geltendem Recht. Den Solidaritätszuschlag nicht einrechnen. Geplante Gesetze rechnet das Programm nicht.`);
    }
    if (person.freierPauschbetrag > pauschbetrag) p.melde(`„freierPauschbetrag“ darf höchstens ${alsText(pauschbetrag)} sein.`);
    return person;
  });
  if (personen.length === 0) l.melde("„personen“ braucht mindestens eine Person.");
  return personen;
}

export function leseFerienwohnungsvergleich(inhalt: string): Datei {
  const daten = leseJson(inhalt);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Datei muss ein JSON-Objekt sein.");
  if (daten["format"] !== FERIENWOHNUNGSVERGLEICH_FORMAT) throw new SteuernFehler(`„format“ muss "${FERIENWOHNUNGSVERGLEICH_FORMAT}" sein.`);
  const fehler: string[] = [];
  const l = new HoldingLeser(daten, "Datei", fehler);
  l.roh("format");
  const name = l.text("name");
  const startjahr = l.ganzeZahl("startjahr", 2000, 2100);
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  ladeWissen("ferienwohnungsvergleich", startjahr);
  const saetze = ladeWissen("aktienvergleich", startjahr);
  const regelsatz = ladeWissen("umsatzsteuer", startjahr).wert("steuersatzRegel");
  const jahre = l.ganzeZahl("jahre", 1, HOECHSTE_JAHRE);
  const lage = leseLage(l, startjahr);

  const g = l.abschnitt("gebaeude");
  const gebaeude = { fertigstellungsjahr: g.ganzeZahl("fertigstellungsjahr", 1500, startjahr), bauantragNachMaerz1985: g.antwort("bauantragNachMaerz1985") };
  if (gebaeude.bauantragNachMaerz1985 && gebaeude.fertigstellungsjahr < 1985) g.melde("„bauantragNachMaerz1985“ ist true, das Gebäude war aber schon vorher fertig.");
  g.unbekannteFelder();
  const m = l.abschnitt("moebel");
  const moebel = { ...nettoUndSteuer(m, regelsatz), jahre: m.ganzeZahl("jahre", 1, 50) };
  if (lage.art === "bestand" && moebel.umsatzsteuer > 0) m.melde("Gehört die Wohnung schon dir, ist „netto“ der Restwert der Möbel nach Abschreibung, und „umsatzsteuer“ muss \"0,00\" sein.");
  m.unbekannteFelder();

  const c = l.abschnitt("kredit");
  const kredit = { betrag: c.positiv("betrag"), tilgung: c.prozent("tilgung", 100), zinssatzPrivat: c.prozent("zinssatzPrivat", HOECHSTE_RENDITE), zinssatzFirma: c.prozent("zinssatzFirma", HOECHSTE_RENDITE) };
  c.unbekannteFelder();

  const e = l.abschnitt("einnahmen");
  const einnahmen = { gaeste: hoechstens(e, "gaeste", e.groesserNull("gaeste")), davon19: e.positiv("davon19"), entwicklung: entwicklung(e, "entwicklung") };
  if (einnahmen.davon19 > einnahmen.gaeste) e.melde("„davon19“ ist höher als alle Einnahmen von Gästen.");
  e.unbekannteFelder();

  const k = l.abschnitt("kosten");
  const [kg, kw] = [k.abschnitt("gaeste", "kosten, gaeste"), k.abschnitt("wohnung", "kosten, wohnung")];
  const kosten = { gaeste: nettoUndSteuer(kg, regelsatz), wohnung: nettoUndSteuer(kw, regelsatz), davonGrundsteuer: k.positiv("davonGrundsteuer"), entwicklung: entwicklung(k, "entwicklung") };
  if (kosten.davonGrundsteuer > kosten.wohnung.netto) k.melde("„davonGrundsteuer“ ist höher als die Kosten der Wohnung.");
  for (const x of [kg, kw, k]) x.unbekannteFelder();

  const nutzung = leseNutzung(l.abschnitt("nutzung"), startjahr, tag(startjahr, 1, 1), null, ladeWissen("vermietung", VERMIETUNG_STAND));
  const selbst = nutzung.selbstnutzung !== "keine";
  const gewinnabsicht = selbst ? l.auswahl("gewinnabsicht", GEWINNABSICHT) : null;
  if (!selbst && l.hat("gewinnabsicht")) l.melde("„gewinnabsicht“ gehört nur in die Datei, wenn ihr die Wohnung auch selbst nutzt.");
  if (gewinnabsicht === "negativ") l.melde("Die Prognose ist negativ. Dann zählt die private Vermietung in der Einkommensteuer meist gar nicht. Das rechnet der Vergleich nicht.");
  if (!l.hat("eigeneMiete")) l.melde("„eigeneMiete“ fehlt: Miete an die UG oder GmbH für eigene Aufenthalte, oder null.");
  let eigeneMiete: Datei["eigeneMiete"] = null;
  if (l.roh("eigeneMiete") !== null) {
    const x = l.abschnitt("eigeneMiete");
    eigeneMiete = { angemessen: hoechstens(x, "angemessen", x.groesserNull("angemessen")), gezahlt: hoechstens(x, "gezahlt", x.positiv("gezahlt")) };
    x.unbekannteFelder();
  }
  if (selbst !== (eigeneMiete !== null)) l.melde(selbst ? "Ihr nutzt die Wohnung auch selbst. Dann braucht „eigeneMiete“ die angemessene und die gezahlte Miete an die Firma." : "Ohne eigene Nutzung muss „eigeneMiete“ null sein.");

  const gewerbe = leseEinordnung(l, saetze.wert("mindesthebesatz"));
  if (gewerbe && lage.art === "bestand") l.melde("Die Ferienwohnung gehört schon zu einem Gewerbe. Wechselt sie in eine Firma, geht es um Entnahme, Aufgabe oder Einbringung des Betriebs. Das wird nicht unterstützt. Bitte an eine Steuerberatung wenden.");
  if (gewerbe && selbst) l.melde("Eigene Nutzung zusammen mit einem Gewerbe wird nicht unterstützt: Sie ist dann eine Entnahme. Bitte an eine Steuerberatung wenden.");

  const u = l.abschnitt("umsatzsteuer");
  const umsatzsteuer = { privat: u.auswahl("privat", FEWO_UMSATZSTEUER), gbr: u.auswahl("gbr", FEWO_UMSATZSTEUER), firma: u.auswahl("firma", FEWO_UMSATZSTEUER), andererUmsatz: u.positiv("andererUmsatz") };
  u.unbekannteFelder();

  const v = l.abschnitt("verkauf");
  const verkauf = { vertrag: v.tag("vertrag"), wertentwicklung: entwicklung(v, "wertentwicklung"), kosten: v.prozent("kosten", HOECHSTE_RENDITE), uebergangZumJahresende: v.antwort("uebergangZumJahresende") };
  const bis = startjahr + jahre - 1;
  if (jahrVon(verkauf.vertrag) !== bis) v.melde(`„vertrag“ muss im letzten Jahr der Rechnung liegen, also ${bis}.`);
  v.unbekannteFelder();

  const verlusteVerrechenbar = l.antwort("verlusteVerrechenbar");
  const personen = lesePersonen(l, lage.art, ladeWissen("firmenverkauf", startjahr).wert("hoechststeuersatz"), saetze.wert("sparerPauschbetrag"));
  if (!l.hat("gbr")) l.melde("„gbr“ fehlt: Kosten der GbR, oder null, wenn sie nicht infrage kommt.");
  let gbr: Datei["gbr"] = null;
  if (l.roh("gbr") !== null) {
    const x = l.abschnitt("gbr");
    gbr = { laufendeKosten: x.positiv("laufendeKosten"), gruendungskosten: x.positiv("gruendungskosten"), anteilGeschenkt: x.antwort("anteilGeschenkt") };
    x.unbekannteFelder();
  }
  for (const wem of ["privat", "firma", ...(gbr ? ["gbr" as const] : [])] as const) {
    const gesamt = summe(personen.map((p) => p.anteile[wem]));
    if (personen.length > 0 && gesamt !== GANZ) l.melde(`Die Anteile „${wem}“ aller Personen müssen zusammen 100 ergeben, hier sind es ${String(gesamt / EIN_PROZENT).replace(".", ",")}.`);
  }
  if (gbr && personen.filter((p) => p.anteile.gbr > 0).length < 2) l.melde("Eine GbR braucht mindestens zwei Personen mit einem Anteil. Bist du allein, gehört bei „gbr“ null hin.");

  const firma = (feld: "ug" | "gmbh"): Firmenangaben => {
    const x = l.abschnitt(feld);
    const f = { hebesatz: x.ganzeZahl("hebesatz", saetze.wert("mindesthebesatz"), 1000), laufendeKosten: x.positiv("laufendeKosten"), gruendungskosten: x.positiv("gruendungskosten") };
    x.unbekannteFelder();
    return f;
  };
  const [ug, gmbh] = [firma("ug"), firma("gmbh")];
  const auszahlung = l.auswahl("auszahlung", AUSZAHLUNGEN);
  const q = l.abschnitt("kuerzung");
  const kuerzung = Object.fromEntries((Object.keys(KUERZUNG_FRAGEN) as Kuerzungsfrage[]).map((f) => [f, q.antwort(f)])) as Record<Kuerzungsfrage, boolean>;
  q.unbekannteFelder();

  const a = l.abschnitt("ausschluss");
  const gruende = (Object.keys(FEWO_VERGLEICH_AUSSCHLUESSE) as FewoVergleichAusschluss[]).filter((f) => a.antwort(f)).map((f) => `Diesen Fall rechnet das Programm nicht: ${FEWO_VERGLEICH_AUSSCHLUESSE[f]}. Bitte an eine Steuerberatung wenden.`);
  a.unbekannteFelder();
  l.unbekannteFelder();
  if (fehler.length + gruende.length > 0) throw new SteuernFehler([...fehler, ...gruende]);
  return { name, startjahr, jahre, lage, gebaeude, moebel, kredit, einnahmen, kosten, nutzung, gewinnabsicht, eigeneMiete, gewerbe, umsatzsteuer, verkauf, verlusteVerrechenbar, personen, gbr, ug, gmbh, auszahlung, kuerzung };
}
