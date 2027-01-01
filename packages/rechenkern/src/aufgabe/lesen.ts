import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { jahrVon } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import { AUFGABE_AUSSCHLUESSE, AUFGABE_FORMAT, type AufgabeAusschluss, type Aufgabedatei } from "./format.ts";

export function leseAufgabe(inhalt: string): Aufgabedatei {
  const daten = leseJson(inhalt);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Aufgabedatei muss ein JSON-Objekt enthalten.");
  if (daten["format"] !== AUFGABE_FORMAT) throw new SteuernFehler(`Aufgabedatei: „format“ muss "${AUFGABE_FORMAT}" sein.`);
  const fehler: string[] = [];
  const l = new HoldingLeser(daten, "Aufgabedatei", fehler);
  l.roh("format");

  const a = l.abschnitt("ausschluss");
  const gruende = (Object.entries(AUFGABE_AUSSCHLUESSE) as [AufgabeAusschluss, readonly [string, string]][]).flatMap(([frage, [text, grund]]) => (a.antwort(frage) ? [`${text} ${grund}`] : []));
  a.unbekannteFelder();
  if (gruende.length > 0) throw new SteuernFehler([...gruende, ...fehler]);

  const jahr = l.ganzeZahl("jahr", 2000, 2100);
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  ladeWissen("aufgabe", jahr); // Ein Jahr ohne Regeln bricht hier ab.

  const gegenstaende = l.liste("gegenstaende", (g) => {
    const zu = g.auswahl("zu", ["aufgabe", "laufend"] as const);
    return { id: g.text("id"), zu, gemeinerWert: g.hat("gemeinerWert") ? g.positiv("gemeinerWert") : null };
  });
  const kosten = l.liste("kosten", (k) => k.text("id"));
  for (const [feld, ids] of [["gegenstaende", gegenstaende.map((g) => g.id)], ["kosten", kosten]] as const) {
    const doppelt = ids.filter((id, i) => ids.indexOf(id) !== i);
    if (doppelt.length > 0) l.melde(`„${feld}“ nennt mehrfach: ${doppelt.join(", ")}.`);
  }
  if (!l.antwort("vollstaendig")) l.melde("„vollstaendig“ ist false. Alles, was zum Betrieb gehört, muss als Anlage in der Buchungsdatei stehen, auch wenn es längst abgeschrieben ist, z. B. Möbel, Kamera oder Rechner. Sonst fehlt Gewinn und vielleicht Umsatzsteuer. Trag es nach.");
  const f = l.abschnitt("freibetrag");
  const freibetrag = { geburtstag: f.tag("geburtstag"), dauerndBerufsunfaehig: f.antwort("dauerndBerufsunfaehig"), schonGenutzt: f.antwort("schonGenutzt") };
  f.unbekannteFelder();
  const datei: Aufgabedatei = { jahr, aufgabe: l.tag("aufgabe"), gegenstaende, kosten, umsatzsteuerVorjahreOffen: l.betrag("umsatzsteuerVorjahreOffen"), hatPersonal: l.antwort("hatPersonal"), freibetrag };
  l.unbekannteFelder();
  if (fehler.length === 0 && jahrVon(datei.aufgabe) !== jahr) l.melde(`„aufgabe“ liegt nicht in ${jahr}.`);
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  return datei;
}
