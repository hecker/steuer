import type { Cent } from "../gemeinsam/geld.ts";
import { type Leser, istObjekt } from "../buchungen/lesen.ts";
import { ANTRIEBE, type Betriebswege, type Fahrzeug, type Fahrzeugkilometer, type Leasing, PRIVATNUTZUNGEN, ZUORDNUNGEN } from "./format.ts";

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

export function leseFahrzeug(l: Leser, id: string): Fahrzeug {
  const text = l.text("text");
  const zuordnung = l.auswahl("zuordnung", ZUORDNUNGEN);
  if (zuordnung === "privat") {
    const kilometer = leseKilometer(l, false);
    if (kilometer === null && l.roh("kilometer") === null) l.melde("„kilometer“ darf bei einem privaten Auto nicht null sein. Davon hängt ab, ob es privat bleiben darf.");
    return { id, text, zuordnung, kilometer: kilometer ?? { gesamt: 1, privat: 0, wege: null }, wege: leseWege(l) };
  }
  const antrieb = l.auswahl("antrieb", ANTRIEBE);
  const privatnutzung = l.auswahl("privatnutzung", PRIVATNUTZUNGEN);
  const hybrid = antrieb !== "hybrid" ? null : unterobjekt(l, "hybrid", "Es braucht „co2“ in Gramm und „reichweite“ in Kilometern, beides steht in den Fahrzeugpapieren.", (h) => ({ co2: h.ganzeZahl("co2", 0, 500), reichweite: h.ganzeZahl("reichweite", 0, 1000) }));
  if (antrieb === "hybrid" && hybrid === null && l.roh("hybrid") === null) l.melde("„hybrid“ darf bei diesem Antrieb nicht null sein.");
  const listenpreis = l.positiv("listenpreis");
  const umsatzsteuer = l.auswahl("umsatzsteuer", ["ganz", "keine"]);
  const umsatzsteuerWert = umsatzsteuer === "ganz" ? l.auswahl("umsatzsteuerWert", ["pauschal", "kilometer"]) : null;
  return { id, text, zuordnung, antrieb, hybrid, listenpreis, privatnutzung, kilometer: leseKilometer(l, privatnutzung !== "pauschal"), wege: leseWege(l), leasing: leseLeasing(l), umsatzsteuer, umsatzsteuerWert };
}
