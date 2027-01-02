import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { type Tag, jahrVon } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import type { Cent } from "../gemeinsam/geld.ts";
import { ladeWissen, unterstuetzteJahre } from "../gemeinsam/wissen.ts";
import { EIN_PROZENT } from "../holding/format.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import {
  AUSFALL_GRUENDE, DARLEHENSKRISE_AUSSCHLUESSE, DARLEHENSKRISE_FORMAT, type Darlehenskrise, GEGENBEWEIS, GELDGEBER_ARTEN, KRISENARTEN, KRISENEREIGNISSE, type Krisenereignis, type Krisengeldgeber, ZAHLT_AUS,
} from "./format.ts";

const BERATUNG = "Bitte an eine Steuerberatung wenden.";

function leseGeldgeber(l: HoldingLeser, abzugsverbot: number): Krisengeldgeber {
  const art = l.auswahl("art", GELDGEBER_ARTEN);
  const name = l.text("name");
  if (art === "nahestehende-person") {
    const g: Krisengeldgeber = { name, art, zinslos: l.antwort("zinslos"), mittelbar: l.antwort("mittelbar") };
    l.unbekannteFelder();
    return g;
  }
  const hoechsterAnteil = l.prozent("hoechsterAnteil", 100);
  if (hoechsterAnteil === 0) l.melde("„hoechsterAnteil“ ist 0. Eine Privatperson ohne direkte Anteile ist eine „nahestehende-person“. Hält sie Anteile über eine andere Firma, kommt dort \"mittelbar\": true dazu. Eine Holding ohne Anteile an der Gesellschaft wird nicht unterstützt.");
  let g: Krisengeldgeber;
  if (art === "gesellschafter") g = { name, art, hoechsterAnteil, mittelbar: l.antwort("mittelbar") };
  else {
    const nahestehend = hoechsterAnteil <= abzugsverbot * EIN_PROZENT && l.antwort("nahestehend");
    const streng = nahestehend || hoechsterAnteil > abzugsverbot * EIN_PROZENT;
    g = { name, art, hoechsterAnteil, nahestehend, gegenbeweis: streng ? l.auswahl("gegenbeweis", GEGENBEWEIS) : null };
  }
  l.unbekannteFelder();
  return g;
}

/** Pflicht: ein Betrag mit Nachweis oder ausdrücklich null */
function leseWert(l: HoldingLeser, betrag: Cent): { werthaltig: Cent | null; nachweis: string | null } {
  if (!l.hat("werthaltig")) l.melde("„werthaltig“ fehlt: Was der Betrag an diesem Tag noch wert ist. Weißt du es nicht, trag null ein.");
  const werthaltig = l.roh("werthaltig") === null || !l.hat("werthaltig") ? null : l.positiv("werthaltig");
  const nachweis = l.textOderNull("nachweis");
  if (werthaltig !== null && werthaltig > betrag) l.melde("„werthaltig“ ist höher als „betrag“.");
  if (werthaltig !== null && nachweis === null) l.melde("„nachweis“ fehlt: Woher kommt der Wert, z. B. Zwischenbilanz und Planung vom selben Monat?");
  return { werthaltig, nachweis };
}

function leseEreignis(kopf: HoldingLeser, art: Krisenereignis, betrag: Cent, datum: Tag): Darlehenskrise["ereignis"] {
  const l = kopf.abschnitt(art);
  let e: Darlehenskrise["ereignis"];
  if (art === "ausfall") e = { art, grund: l.auswahl("grund", AUSFALL_GRUENDE) };
  else if (art === "rangruecktritt") {
    const zahltAus = l.auswahl("zahltAus", ZAHLT_AUS);
    e = { art, zahltAus, ...(zahltAus === "nur-gewinne-oder-ueberschuesse" ? leseWert(l, betrag) : { werthaltig: null, nachweis: null }) };
  } else {
    const wert = leseWert(l, betrag);
    // Ohne werthaltigen Teil gibt es keine Einlage, die Antwort ändert dann nichts.
    const kapitalruecklage = ((wert.werthaltig ?? 0) > 0 || l.hat("kapitalruecklage")) && l.antwort("kapitalruecklage");
    const besserungsschein = l.antwort("besserungsschein");
    const besserungAm = l.hat("besserungAm") && l.roh("besserungAm") !== null ? l.tag("besserungAm") : null;
    if (besserungAm !== null && !besserungsschein) l.melde("„besserungAm“ geht nur mit „besserungsschein“: true.");
    if (besserungAm !== null && besserungAm <= datum) l.melde("„besserungAm“ muss nach dem Verzicht liegen.");
    e = { art, ...wert, kapitalruecklage, besserungsschein, besserungAm };
  }
  l.unbekannteFelder();
  return e;
}

function leseKrise(l: HoldingLeser, betrag: Cent, jetzt: Cent): Darlehenskrise["krise"] {
  const art = l.auswahl("art", KRISENARTEN);
  const wert = art === "stehen-gelassen" ? l.positiv("wert") : null;
  if (wert !== null && wert > betrag) l.melde("„wert“ ist höher als „betrag“.");
  if (wert !== null && jetzt > wert) l.melde(`Nicht unterstützt: Der Betrag ist beim Verzicht mehr wert als beim Eintritt der Krise. Wie sich das auf § 17 und § 20 EStG verteilt, ist nicht amtlich belegt. ${BERATUNG}`);
  if (art !== "keine" && art !== "unklar") l.nur("zwischendurchErholt", false, `Nicht unterstützt: Die Gesellschaft hatte sich zwischendurch erholt. Dann gibt es mehr als eine Krise. ${BERATUNG}`);
  l.unbekannteFelder();
  return { art, wert };
}

export function leseDarlehenskrise(inhalt: string, heute: Tag): Darlehenskrise {
  const daten = leseJson(inhalt);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Krisendatei muss ein JSON-Objekt sein.");
  if (daten["format"] !== DARLEHENSKRISE_FORMAT) throw new SteuernFehler(`Krisendatei: „format“ muss "${DARLEHENSKRISE_FORMAT}" sein.`);
  const fehler: string[] = [];
  const l = new HoldingLeser(daten, "Krisendatei", fehler);
  l.roh("format");
  const datum = l.tag("datum");
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  const art = l.auswahl("ereignis", Object.keys(KRISENEREIGNISSE) as Krisenereignis[]);
  const erstes = Math.min(...unterstuetzteJahre("darlehenskrise"));
  if (art === "verzicht" && jahrVon(datum) < erstes) {
    throw new SteuernFehler(`Ein Verzicht vor ${erstes} wird nicht unterstützt. Such den unterschriebenen Verzicht heraus und sieh nach, ob er in den Abschlüssen seit ${jahrVon(datum)} richtig steht. Geh mit beidem zu einer Steuerberatung.`);
  }
  const wissen = ladeWissen("darlehenskrise", jahrVon(datum)); // bricht bei einem Jahr ohne Wissen ab
  const betrag = l.groesserNull("betrag");
  const geldgeber = leseGeldgeber(l.abschnitt("geldgeber"), wissen.wert("abzugsverbot"));
  const ereignis = leseEreignis(l, art, betrag, datum);
  const ab1 = geldgeber.art === "gesellschafter" && !geldgeber.mittelbar && geldgeber.hoechsterAnteil >= wissen.wert("wesentlicheBeteiligung") * EIN_PROZENT;
  const d: Darlehenskrise = {
    gesellschaft: l.text("gesellschaft"), darlehen: l.text("darlehen"), datum, gewaehrtAm: l.tag("gewaehrtAm"), offenVorher: l.groesserNull("offenVorher"), betrag, geldgeber, ereignis,
    krise: ab1 && art !== "rangruecktritt" ? leseKrise(l.abschnitt("krise"), betrag, ereignis.art === "verzicht" ? ereignis.werthaltig ?? 0 : 0) : null,
  };
  if (d.gewaehrtAm > datum) l.melde("„gewaehrtAm“ liegt nach „datum“.");
  if (betrag > d.offenVorher) l.melde("„betrag“ ist höher als „offenVorher“.");
  if (art === "ausfall" && datum > heute) l.melde("Ein Ausfall kann nicht in der Zukunft liegen. Er zählt erst, wenn feststeht, dass nichts mehr kommt.");
  if (art === "ausfall" && betrag !== d.offenVorher) l.melde("Bei einem Ausfall geht es um den ganzen Rest. Zieh ab, was schon zurückgezahlt wurde oder noch kommt, „betrag“ und „offenVorher“ sind dann gleich.");
  const a = l.abschnitt("ausschluss");
  for (const [frage, text] of Object.entries(DARLEHENSKRISE_AUSSCHLUESSE)) if (a.antwort(frage)) fehler.push(`Nicht unterstützt: ${text} ${BERATUNG}`);
  a.unbekannteFelder();
  l.unbekannteFelder();
  if (fehler.length > 0) throw new SteuernFehler([...new Set(fehler)]);
  return d;
}
