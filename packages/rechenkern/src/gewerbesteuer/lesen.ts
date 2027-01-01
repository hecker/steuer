import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import { type Finanzierungskosten, GEWST_AUSSCHLUESSE, GEWST_FORMAT, type Gewerbesteuerangaben, type GewstAusschluss } from "./format.ts";

const HOECHSTER_HEBESATZ = 2000;

function leseFinanzierung(l: HoldingLeser): Finanzierungskosten {
  /** Das Feld muss dastehen. null heißt: aus der Buchungsdatei. */
  const oderNull = (feld: string): number | null => {
    if (l.hat(feld)) return l.roh(feld) === null ? null : l.positiv(feld);
    l.melde(`„${feld}“ fehlt. Stimmt der Betrag in der Buchungsdatei, null eintragen.`);
    return null;
  };
  const f = { schuldzinsen: oderNull("schuldzinsen"), mieteGeraete: oderNull("mieteGeraete"), mieteRaeume: oderNull("mieteRaeume"), lizenzen: l.positiv("lizenzen"), mietfahrzeuge: l.positiv("mietfahrzeuge"), begruendung: l.textOderNull("begruendung") };
  l.unbekannteFelder();
  return f;
}

export function leseGewerbesteuerangaben(inhalt: string): Gewerbesteuerangaben {
  const daten = leseJson(inhalt);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Gewerbesteuerdatei muss ein JSON-Objekt sein.");
  if (daten["format"] !== GEWST_FORMAT) throw new SteuernFehler(`Gewerbesteuerdatei: „format“ muss "${GEWST_FORMAT}" sein.`);
  const fehler: string[] = [];
  const l = new HoldingLeser(daten, "Gewerbesteuerdatei", fehler);
  l.roh("format");
  const jahr = l.ganzeZahl("jahr", 2000, 2100);
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  ladeWissen("gewerbesteuererklaerung", jahr); // bricht bei einem Jahr ohne Wissen ab

  const angaben: Gewerbesteuerangaben = {
    jahr,
    betrieb: l.text("betrieb"),
    gemeinde: l.text("gemeinde"),
    hebesatz: l.ganzeZahl("hebesatz", ladeWissen("gewerbesteuer", jahr).wert("mindesthebesatz"), HOECHSTER_HEBESATZ),
    finanzierung: leseFinanzierung(l.abschnitt("finanzierung")),
    spenden: l.liste("spenden", (s) => ({ an: s.text("an"), betrag: s.groesserNull("betrag") })),
    verlustvortrag: l.positiv("verlustvortrag"),
    gleicheBeteiligteSeitVerlust: l.hat("gleicheBeteiligteSeitVerlust") ? l.antwort("gleicheBeteiligteSeitVerlust") : null,
    vomFinanzamtVerlangt: l.antwort("vomFinanzamtVerlangt"),
    vorauszahlungen: l.positiv("vorauszahlungen"),
  };
  const a = l.abschnitt("ausschluss");
  for (const [frage, text] of Object.entries(GEWST_AUSSCHLUESSE) as [GewstAusschluss, string][]) if (a.antwort(frage)) fehler.push(`Nicht unterstützt: ${text} Bitte an eine Steuerberatung wenden.`);
  a.unbekannteFelder();
  l.unbekannteFelder();
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  return angaben;
}
