import type { Cent } from "../gemeinsam/geld.ts";
import { tagAlsText } from "../gemeinsam/datum.ts";
import { type Leser, istObjekt } from "../buchungen/lesen.ts";
import { ANTRIEBE, type Betriebswege, type Fahrzeug, type Fahrzeugkilometer, type Firmenwagen, type Leasing, PRIVATNUTZUNGEN, UEBERLASSUNG_AUSSCHLUESSE, type Ueberlassung, ZUORDNUNGEN } from "./format.ts";

const KM_MAX = 300_000;

/** Ein Unterobjekt, das dastehen muss. null heißt bewusst: gibt es nicht. */
function unterobjekt<T>(l: Leser, feld: string, wofuer: string, lese: (u: Leser) => T): T | null {
  if (!l.hat(feld)) {
    l.melde(`Das Feld „${feld}“ fehlt. ${wofuer}`);
    return null;
  }
  const roh = l.roh(feld);
  if (roh === null) return null;
  if (!istObjekt(roh)) {
    l.melde(`„${feld}“ muss ein Objekt oder null sein. ${wofuer}`);
    return null;
  }
  const u = l.unter(feld, roh);
  const ergebnis = lese(u);
  u.unbekannteFelder();
  return ergebnis;
}

function leseKilometer(l: Leser, mitWegen: boolean): Fahrzeugkilometer | null {
  return unterobjekt(l, "kilometer", "Es braucht „gesamt“ und „privat“, jeweils für dieses Jahr.", (k) => {
    const gesamt = k.ganzeZahl("gesamt", 1, KM_MAX);
    const privat = k.ganzeZahl("privat", 0, KM_MAX);
    const wege = mitWegen ? k.ganzeZahl("wege", 0, KM_MAX) : null;
    if (privat + (wege ?? 0) > gesamt) k.melde("Private Fahrten und Wege zum Betrieb sind zusammen mehr als „gesamt“.");
    return { gesamt, privat, wege };
  });
}

const leseWege = (l: Leser): Betriebswege | null =>
  unterobjekt(l, "wege", "Gemeint sind Wege zwischen Wohnung und Betrieb. Gibt es keine, trag null ein.", (w) => ({
    entfernung: w.ganzeZahl("entfernung", 1, 1000), tage: w.ganzeZahl("tage", 1, 366), monate: w.hat("monate") ? w.ganzeZahl("monate", 1, 12) : null,
  }));

function leseLeasing(l: Leser): Leasing | null {
  if (!l.hat("leasing")) return null;
  return unterobjekt(l, "leasing", "Bei einem gekauften Auto lass es weg.", (x) => {
    const beginn = x.tag("beginn");
    const ende = x.tag("ende");
    if (ende < beginn) x.melde("„ende“ liegt vor „beginn“.");
    const sonderzahlung = unterobjekt(x, "sonderzahlung", "Gab es am Anfang keine Sonderzahlung, trag null ein.", (s): { kosten: Cent; bezahltAm: string } => ({ kosten: s.positiv("kosten"), bezahltAm: s.tag("bezahltAm") }));
    return { beginn, ende, sonderzahlung };
  });
}

const VGA = "Ohne klare Vereinbarung vor Beginn, die auch so gelebt wird, ist die private Nutzung durch Gesellschafter in der Regel eine verdeckte Gewinnausschüttung: Sie mindert den Gewinn nicht, und der Gesellschafter versteuert sie wie eine Ausschüttung (§ 8 Abs. 3 Satz 2 KStG, BMF-Schreiben vom 03.04.2012). Das rechnet das Programm nicht. Bitte an eine Steuerberatung wenden.";

function leseUeberlassung(l: Leser, antrieb: Firmenwagen["antrieb"]): Ueberlassung | null {
  const feld = "ueberlassung";
  if (l.hat(feld) && l.roh(feld) === null) {
    l.melde(`„${feld}“ ist null, es gibt also keine Vereinbarung. ${VGA}`);
    return null;
  }
  return unterobjekt(l, feld, `Es beschreibt, wer das Auto seit wann laut Vertrag privat fahren darf. Gibt es keine Vereinbarung, geht es hier nicht weiter. ${VGA}`, (u) => {
    const person = u.text("person");
    const ja = (name: string, frage: string): boolean => {
      if (!u.hat(name)) u.melde(`„${name}“ fehlt. ${frage} Trag true für Ja oder false für Nein ein.`);
      return u.jaNein(name, false);
    };
    const gesellschafter = ja("gesellschafter", "Ist die Person an der Gesellschaft beteiligt, auch über eine Holding?");
    const von = u.tag("von");
    if (!u.hat("bis")) u.melde("„bis“ fehlt. Darf die Person das Auto weiter privat fahren, trag null ein, sonst den letzten Tag.");
    const bis = (u.roh("bis") ?? null) === null ? null : u.tag("bis");
    if (bis !== null && bis < von) u.melde("„bis“ liegt vor „von“.");
    let ersteUeberlassung: string | null = null;
    if (u.hat("ersteUeberlassung")) {
      ersteUeberlassung = u.tag("ersteUeberlassung");
      if (ersteUeberlassung > von) u.melde("„ersteUeberlassung“ liegt nach „von“.");
    } else if (antrieb !== "verbrenner") u.melde("„ersteUeberlassung“ fehlt. An welchem Tag durfte zum ersten Mal jemand dieses Auto der Gesellschaft privat fahren? Auch eine andere Person oder die Zeit eines Leasings zählt. Davon hängt die Kürzung für Elektroautos und Hybride ab. War es niemand vorher, ist es derselbe Tag wie „von“.");
    let vereinbartAm = von;
    if (!u.hat("vereinbartAm")) u.melde(`„vereinbartAm“ fehlt. An welchem Tag wurde die private Nutzung im Arbeitsvertrag oder Vertrag der Geschäftsführung vereinbart? Gibt es keine Vereinbarung, trag null ein.`);
    else if (u.roh("vereinbartAm") === null) u.melde(`Die private Nutzung ist nicht vereinbart. ${VGA}`);
    else {
      vereinbartAm = u.tag("vereinbartAm");
      if (vereinbartAm > von) u.melde(`Die private Nutzung ist erst am ${tagAlsText(vereinbartAm)} vereinbart, sie begann aber schon am ${tagAlsText(von)}. ${VGA}`);
    }
    const imLohn = ja("imLohn", "Steht die private Nutzung jeden Monat als Lohn in der Abrechnung, und wird der Vertrag auch sonst eingehalten?");
    if (!imLohn && u.roh("imLohn") === false) u.melde(`Die private Nutzung steht nicht jeden Monat in der Lohnabrechnung. ${VGA}`);
    const entfernung = unterobjekt(u, "wege", "Gemeint sind Wege zwischen Wohnung und erster Tätigkeitsstätte, für die das Auto genutzt werden darf. Gibt es keine, trag null ein.", (w) => w.ganzeZahl("entfernung", 1, 1000));
    const roh = u.roh("ausschluss");
    const a = u.unter("ausschluss", istObjekt(roh) ? roh : {});
    for (const [name, text] of Object.entries(UEBERLASSUNG_AUSSCHLUESSE)) {
      if (!a.hat(name)) a.melde(`„${name}“ fehlt. Trag true für Ja oder false für Nein ein. ${text}`);
      else if (a.jaNein(name, false)) a.melde(`„${name}“: ${text} Das wird nicht unterstützt. ${name === "ohneBeschluss" ? VGA : "Bitte an eine Steuerberatung oder ein Lohnbüro wenden."}`);
    }
    a.unbekannteFelder();
    return { person, gesellschafter, vereinbartAm, von, bis, ersteUeberlassung, entfernung };
  });
}

function leseAntrieb(l: Leser): Pick<Firmenwagen, "antrieb" | "hybrid"> {
  const antrieb = l.auswahl("antrieb", ANTRIEBE);
  const hybrid = antrieb !== "hybrid" ? null : unterobjekt(l, "hybrid", "Es braucht „co2“ in Gramm und „reichweite“ in Kilometern, beides steht in den Fahrzeugpapieren.", (h) => ({ co2: h.ganzeZahl("co2", 0, 500), reichweite: h.ganzeZahl("reichweite", 0, 1000) }));
  if (antrieb === "hybrid" && hybrid === null && l.roh("hybrid") === null) l.melde("„hybrid“ darf bei diesem Antrieb nicht null sein.");
  return { antrieb, hybrid };
}

export function leseFahrzeug(l: Leser, id: string): Fahrzeug {
  const text = l.text("text");
  const zuordnung = l.auswahl("zuordnung", ZUORDNUNGEN);
  if (zuordnung === "privat") {
    const kilometer = leseKilometer(l, false);
    if (kilometer === null && l.roh("kilometer") === null) l.melde("„kilometer“ darf bei einem privaten Auto nicht null sein. Davon hängt ab, ob es privat bleiben darf.");
    return { id, text, zuordnung, kilometer: kilometer ?? { gesamt: 1, privat: 0, wege: null }, wege: leseWege(l) };
  }
  if (zuordnung === "ueberlassen") {
    const antrieb = leseAntrieb(l);
    const ueberlassung = leseUeberlassung(l, antrieb.antrieb) ?? { person: "", gesellschafter: false, vereinbartAm: "1900-01-01", von: "1900-01-01", bis: null, ersteUeberlassung: null, entfernung: null };
    return { id, text, zuordnung, ...antrieb, listenpreis: l.positiv("listenpreis"), leasing: leseLeasing(l), ueberlassung };
  }
  const { antrieb, hybrid } = leseAntrieb(l);
  const privatnutzung = l.auswahl("privatnutzung", PRIVATNUTZUNGEN);
  const listenpreis = l.positiv("listenpreis");
  const umsatzsteuer = l.auswahl("umsatzsteuer", ["ganz", "keine"]);
  const umsatzsteuerWert = umsatzsteuer === "ganz" ? l.auswahl("umsatzsteuerWert", ["pauschal", "kilometer"]) : null;
  return { id, text, zuordnung, antrieb, hybrid, listenpreis, privatnutzung, kilometer: leseKilometer(l, privatnutzung !== "pauschal"), wege: leseWege(l), leasing: leseLeasing(l), umsatzsteuer, umsatzsteuerWert };
}
