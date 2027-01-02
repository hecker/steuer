import type { Buchhaltung } from "../buchungen/format.ts";
import { type Wertabgabe, abziehbareVorsteuer, verteile } from "../buchungen/gemischt.ts";
import { jahrVon, monatsende, tag } from "../gemeinsam/datum.ts";
import { anteil } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import type { Betriebsfahrzeug } from "./format.ts";
import { anlageVon, betriebsfahrzeuge, einsatz, einsatzIm, grundwert, zaehleMonate } from "./monate.ts";

export interface Fahrzeugwertabgabe extends Wertabgabe {
  /** id des Fahrzeugs */
  id: string;
}

/** Ohne Kürzung für Elektroautos: Sie gilt in der Umsatzsteuer nicht (UStAE Abschnitt 15.23 Abs. 5 Satz 4 Nr. 1 Buchst. a). */
function pauschal(b: Buchhaltung, f: Betriebsfahrzeug): Wertabgabe[] {
  const w = ladeWissen("fahrzeug", b.jahr);
  const jeMonat = anteil(grundwert(f.listenpreis, 1, w), w.wert("privatSatz") * (100 - w.wert("umsatzsteuerAbschlag")), 100 * 100);
  return (zaehleMonate(b).monate.get(f.id) ?? []).map((m) => ({ datum: monatsende(tag(b.jahr, m, 1)), betrag: jeMonat }));
}

/** Privater Anteil an allen Kosten mit Vorsteuer. Der Kaufpreis verteilt sich auf höchstens fünf Jahre (UStAE Abschnitt 15.23 Abs. 5 Satz 3). */
function nachKilometern(b: Buchhaltung, f: Betriebsfahrzeug): Wertabgabe[] {
  const k = f.kilometer;
  if (!k || !einsatzIm(einsatz(b, f), b.jahr)) return [];
  const privat = (cent: number): number => anteil(cent, k.privat, k.gesamt);
  const a = anlageVon(b, f);
  const kauf = a && abziehbareVorsteuer(b.firma, a) !== 0 ? verteile(a, privat(a.netto), Math.min(a.nutzungsdauerJahre ?? 0, ladeWissen("umsatzsteuer", b.jahr).wert("wertabgabeJahre")) * 12, b.jahr) : [];
  const laufend = b.buchungen.flatMap((x) => x.art === "ausgabe" && x.fahrzeug === f.id && jahrVon(x.leistungsdatum) === b.jahr && abziehbareVorsteuer(b.firma, x) !== 0 ? [{ datum: monatsende(x.leistungsdatum), betrag: privat(x.netto) }] : []);
  const jeMonat = new Map<string, number>();
  for (const x of [...kauf, ...laufend]) jeMonat.set(x.datum, (jeMonat.get(x.datum) ?? 0) + x.betrag);
  return [...jeMonat].sort(([x], [y]) => (x < y ? -1 : 1)).map(([datum, betrag]) => ({ datum, betrag }));
}

/** Private Nutzung der Autos je Monat, netto zu 19 % (§ 3 Abs. 9a Nr. 1, § 10 Abs. 4 Satz 1 Nr. 2 UStG) */
export function fahrzeugwertabgaben(b: Buchhaltung): Fahrzeugwertabgabe[] {
  if (b.firma.umsatzsteuer === "kleinunternehmer") return [];
  return betriebsfahrzeuge(b).filter((f) => f.umsatzsteuer === "ganz")
    .flatMap((f) => (f.umsatzsteuerWert === "pauschal" ? pauschal(b, f) : nachKilometern(b, f)).filter((w) => w.betrag !== 0).map((w) => ({ id: f.id, ...w })));
}
