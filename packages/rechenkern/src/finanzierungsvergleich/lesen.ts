import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { jahrVon } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { alsText } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { prozentText } from "../holding/abschluss.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import { leseFrueheren } from "../schenkung/lesen.ts";
import {
  type Elternteil, FINANZIERUNG_AUSSCHLUESSE, FINANZIERUNG_FORMAT, type Finanzierungsausschluss, type Finanzierungsdatei, NAHESTEHEND, VERGLEICH_TILGUNG, WEITERGABE,
} from "./format.ts";

const HOECHSTER_BETRAG = 1_000_000_000;
/** Bis zu diesem Gewinn ist der Abzug alter Verluste nicht begrenzt (§ 10d Abs. 2 EStG). */
const HOECHSTER_GEWINN = 100_000_000;
const MAX_ELTERN = 2;

function leseElternteil(l: HoldingLeser, pauschbetrag: number): Elternteil {
  const e: Elternteil = {
    name: l.text("name"), betrag: l.groesserNull("betrag"), steuersatz: l.prozent("steuersatz", 50), freierPauschbetrag: l.positiv("freierPauschbetrag"),
    nahestehend: l.auswahl("nahestehend", NAHESTEHEND), fruehere: l.roh("fruehere"),
  };
  l.liste("fruehere", leseFrueheren);
  if (e.betrag > HOECHSTER_BETRAG) l.melde(`„betrag“ darf höchstens ${alsText(HOECHSTER_BETRAG)} sein.`);
  if (e.freierPauschbetrag > pauschbetrag) l.melde(`„freierPauschbetrag“ darf höchstens ${alsText(pauschbetrag)} sein. Gemeint ist der Teil einer Person, den andere Geldanlagen nicht brauchen.`);
  return e;
}

export function leseFinanzierung(inhalt: string): Finanzierungsdatei {
  const daten = leseJson(inhalt);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Datei muss ein JSON-Objekt sein.");
  if (daten["format"] !== FINANZIERUNG_FORMAT) throw new SteuernFehler(`„format“ muss "${FINANZIERUNG_FORMAT}" sein.`);
  const fehler: string[] = [];
  const l = new HoldingLeser(daten, "Datei", fehler);
  l.roh("format");
  const name = l.text("name");
  const auszahlung = l.tag("auszahlung");
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  ladeWissen("finanzierungsvergleich", jahrVon(auszahlung));
  const aktien = ladeWissen("aktienvergleich", jahrVon(auszahlung));

  const eltern = l.liste("eltern", (e) => leseElternteil(e, aktien.wert("sparerPauschbetrag")));
  if (eltern.length === 0 || eltern.length > MAX_ELTERN) l.melde("„eltern“ braucht einen oder zwei Einträge: je Elternteil das Geld, das diesem Elternteil gehört.");

  const k = l.abschnitt("kind");
  const kind = { name: k.text("name"), steuersatz: k.prozent("steuersatz", 50) };
  k.unbekannteFelder();

  const h = l.abschnitt("holding");
  const holding = {
    name: h.text("name"), hebesatz: h.ganzeZahl("hebesatz", aktien.wert("mindesthebesatz"), 1000),
    gewinn: h.positiv("gewinn"), gewerbeertrag: h.positiv("gewerbeertrag"), andereFinanzierungskosten: h.positiv("andereFinanzierungskosten"),
  };
  for (const feld of ["gewinn", "gewerbeertrag"] as const) if (holding[feld] > HOECHSTER_GEWINN) h.melde(`Nicht unterstützt: „${feld}“ über ${alsText(HOECHSTER_GEWINN)} im Jahr.`);
  h.unbekannteFelder();

  const d = l.abschnitt("darlehen");
  const laufzeit = d.ganzeZahl("laufzeit", 1, 30);
  const zinssatz = d.prozent("zinssatz", 20);
  const tilgung = d.auswahl("tilgung", VERGLEICH_TILGUNG);
  let vergleichszins: Finanzierungsdatei["darlehen"]["vergleichszins"] = null;
  if (!d.hat("vergleichszins")) d.melde("„vergleichszins“ fehlt. Trag den Zins ein, den ein Fremder verlangt hätte, mit Beleg, sonst null.");
  else if (d.roh("vergleichszins") !== null) {
    const v = d.abschnitt("vergleichszins");
    vergleichszins = { satz: v.prozent("satz", 20), quelle: v.text("quelle"), vom: v.tag("vom") };
    if (vergleichszins.satz === 0) v.melde("„satz“ muss größer als 0 sein. Gibt es keinen Vergleich, schreib null.");
    v.unbekannteFelder();
  }
  d.unbekannteFelder();

  const w = l.abschnitt("weitergabe");
  const weitergabe: Finanzierungsdatei["weitergabe"] = w.auswahl("art", WEITERGABE) === "darlehen" ? { art: "darlehen", zinssatz: w.prozent("zinssatz", 20) } : { art: "einlage" };
  w.unbekannteFelder();

  const kirchensteuer = l.antwort("kirchensteuer");
  const a = l.abschnitt("ausschluss");
  const gruende = (Object.keys(FINANZIERUNG_AUSSCHLUESSE) as Finanzierungsausschluss[]).filter((frage) => a.antwort(frage)).map((frage) => `Nicht unterstützt: ${FINANZIERUNG_AUSSCHLUESSE[frage]}`);
  a.unbekannteFelder();
  l.unbekannteFelder();
  if (fehler.length + gruende.length > 0) throw new SteuernFehler([...fehler, ...gruende]);

  const zuHoch = (satz: number, wer: string): void => {
    if (vergleichszins && satz > vergleichszins.satz) fehler.push(`Nicht unterstützt: ${wer} ${prozentText(satz)} Zinsen, mehr als dein Vergleichszins von ${prozentText(vergleichszins.satz)}. Der Teil darüber kann eine verdeckte Gewinnausschüttung oder eine Schenkung an die Geldgeber sein (§ 8 Abs. 3 Satz 2 KStG, H 8.5 KStH).`);
  };
  zuHoch(zinssatz, "Die Eltern bekommen");
  if (weitergabe.art === "darlehen") {
    zuHoch(weitergabe.zinssatz, "Das Kind bekommt von der Holding");
    if (weitergabe.zinssatz < zinssatz) fehler.push("Nicht unterstützt: Das Kind bekommt von der Holding weniger Zinsen, als es den Eltern zahlt. Ob es den Verlust abziehen darf, ist nicht sicher.");
  }
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  return { name, auszahlung, kirchensteuer, eltern, kind, holding, darlehen: { laufzeit, zinssatz, tilgung, vergleichszins }, weitergabe };
}
