import { jahrVon } from "../../gemeinsam/datum.ts";
import { type Cent, alsText } from "../../gemeinsam/geld.ts";
import { ladeWissen } from "../../gemeinsam/wissen.ts";
import type { Menge } from "../../krypto/format.ts";
import { leseMenge } from "../../krypto/menge.ts";
import type { HoldingLeser } from "../lesen.ts";
import { abgerundet, vomHundert } from "../steuern.ts";
import {
  DEPOTBEWEGUNGEN, DEPOT_AUSSCHLUESSE, type Depot, type Depotbestand, type Depotbewegung, type Depotschluss, FONDSARTEN, type Fondsvorjahr, WERTPAPIERARTEN, type Wertpapier, type Wertpapierart,
  ZUORDNUNGEN,
} from "./format.ts";

const OHNE_BESCHEINIGUNG = "Ohne Steuerbescheinigung wird die einbehaltene Steuer nicht angerechnet (§ 36 Abs. 2 Nr. 2 EStG). Bitte bei der Bank anfordern.";

function menge(l: HoldingLeser, feld: string, auchNull = false): Menge {
  const wert = l.roh(feld);
  if (auchNull && typeof wert === "string" && /^0([.,]0{1,18})?$/.test(wert)) return 0n;
  const gelesen = typeof wert === "string" ? leseMenge(wert) : null;
  if (gelesen === null) l.melde(`„${feld}“ muss eine Zahl ${auchNull ? "ab" : "über"} 0 in Anführungszeichen mit höchstens 18 Nachkommastellen sein, z. B. "12,5".`);
  return gelesen ?? 1n;
}

const freiwillig = (l: HoldingLeser, feld: string): boolean | null => (l.hat(feld) ? l.jaNein(feld, false) : null);

/** Fehlt das Feld, ist es ein Fehler. null heißt bewusst: nichts da. */
function abschnittOderNull<T>(l: HoldingLeser, feld: string, name: string, nichts: string, lies: (a: HoldingLeser) => T): T | null {
  if (!l.hat(feld)) l.melde(`„${feld}“ fehlt. ${nichts}, null eintragen.`);
  if (!l.hat(feld) || l.roh(feld) === null) return null;
  const a = l.abschnitt(feld, `${name}, „${feld}“`);
  const ergebnis = lies(a);
  a.unbekannteFelder();
  return ergebnis;
}

function leseBestand(l: HoldingLeser, art: Wertpapierart): Depotbestand {
  const b = {
    menge: menge(l, "menge"), anschaffungskosten: l.positiv("anschaffungskosten"), nebenkosten: l.positiv("nebenkosten"), handelswert: l.positiv("handelswert"), steuerwert: l.positiv("steuerwert"),
    vorabpauschalen: art === "fonds" ? l.positiv("vorabpauschalen") : 0,
    stueckzinsen: art === "anleihe" ? l.positiv("stueckzinsen") : 0,
  };
  if (b.nebenkosten > b.anschaffungskosten) l.melde("„nebenkosten“ ist ein Teil von „anschaffungskosten“ und kann nicht höher sein.");
  if (b.steuerwert > b.anschaffungskosten) l.melde("„steuerwert“ darf nicht über „anschaffungskosten“ liegen.");
  if (b.handelswert > b.steuerwert) l.melde("„handelswert“ liegt über „steuerwert“. Eine Abschreibung nur in der Steuerbilanz wird nicht unterstützt.");
  return b;
}

/** Passt der Steuerabzug? Banken im Ausland behalten nichts ein, deshalb ist auch 0 möglich. */
function leseSteuerabzug(l: HoldingLeser, jahr: number, hoechstens: Cent, genau: boolean, grund: string): { kapitalertragsteuer: Cent; solidaritaetszuschlag: Cent } {
  const kapitalertragsteuer = l.positiv("kapitalertragsteuer");
  const solidaritaetszuschlag = l.positiv("solidaritaetszuschlag");
  // Die Bank rundet je Anteil, deshalb wächst die erlaubte Abweichung mit dem Betrag.
  const spielraum = Math.max(10, Math.ceil(hoechstens / 100));
  const passt = kapitalertragsteuer <= hoechstens + spielraum && (!genau || kapitalertragsteuer === 0 || kapitalertragsteuer >= hoechstens - spielraum);
  if (!passt) l.melde(`„kapitalertragsteuer“ ist ${alsText(kapitalertragsteuer)}, erwartet ${genau ? "werden" : "werden höchstens"} ${alsText(hoechstens)} (${grund}). Bitte mit der Abrechnung vergleichen.`);
  const soli = abgerundet(kapitalertragsteuer, ladeWissen("ausschuettung", jahr).wert("soliSatz"), 1);
  if (Math.abs(soli - solidaritaetszuschlag) > 2) l.melde(`„solidaritaetszuschlag“ ist ${alsText(solidaritaetszuschlag)}, zu dieser Kapitalertragsteuer gehören ${alsText(soli)}. Kirchensteuer gibt es bei einer GmbH oder UG nicht.`);
  if (kapitalertragsteuer > 0 && !l.antwort("steuerbescheinigung")) l.melde(OHNE_BESCHEINIGUNG);
  else l.jaNein("steuerbescheinigung", false);
  return { kapitalertragsteuer, solidaritaetszuschlag };
}

function leseFondsvorjahr(l: HoldingLeser): Fondsvorjahr {
  const kapitalertragsteuer = l.positiv("kapitalertragsteuer");
  if (kapitalertragsteuer > 0 && !l.antwort("steuerbescheinigung")) l.melde(OHNE_BESCHEINIGUNG);
  else l.jaNein("steuerbescheinigung", false);
  return {
    preisAnfang: menge(l, "preisAnfang"), preisEnde: menge(l, "preisEnde"), ausschuettung: menge(l, "ausschuettungJeAnteil", true),
    zukaeufe: l.liste("zukaeufe", (z) => ({ monat: z.ganzeZahl("monat", 1, 12), menge: menge(z, "menge") })),
    kapitalertragsteuer, solidaritaetszuschlag: l.positiv("solidaritaetszuschlag"), beleg: l.hat("beleg") && l.roh("beleg") !== null ? l.text("beleg") : null,
  };
}

const leseSchluss = (l: HoldingLeser, art: Wertpapierart): Depotschluss => ({
  menge: menge(l, "menge"), kurswert: l.positiv("kurswert"), stueckzinsen: art === "anleihe" ? l.positiv("stueckzinsen") : 0,
  dauerhaft: freiwillig(l, "dauerhaft"), steuerlicheAbschreibung: freiwillig(l, "steuerlicheAbschreibung"), nebenkosten: l.betragOderNull("nebenkosten"),
  mehrAlsHaelfteAktien: art === "fonds" ? freiwillig(l, "mehrAlsHaelfteAktien") : null,
});

function leseWertpapier(l: HoldingLeser, laufend: boolean): Wertpapier {
  const name = l.text("name");
  const art = l.auswahl("art", WERTPAPIERARTEN);
  const land = art === "aktie" ? l.text("land") : null;
  if (land !== null && land !== "" && !/^[A-Z]{2}$/.test(land)) l.melde("„land“ ist das Land, in dem die Gesellschaft sitzt, mit zwei Großbuchstaben, z. B. \"DE\" oder \"US\".");
  const fondsart = art === "fonds" ? l.auswahl("fondsart", FONDSARTEN) : null;
  if (fondsart !== null) l.text("nachweisFondsart");
  const anfang = abschnittOderNull(l, "anfang", name, "Gab es am 1. Januar keinen Bestand", (a) => leseBestand(a, art));
  const vorjahr = art === "fonds" && anfang ? l.abschnitt("vorjahr", `${name}, „vorjahr“`) : null;
  const wertpapier = {
    name, art, land, fondsart, anfang,
    zuordnung: l.auswahl("zuordnung", ZUORDNUNGEN),
    kaeufeZuordenbar: art === "krypto" && l.antwort("kaeufeZuordenbar"),
    vorjahr: vorjahr && leseFondsvorjahr(vorjahr),
    ende: laufend && !l.hat("ende") ? null : abschnittOderNull(l, "ende", name, "Ist am 31.12. nichts mehr da", (a) => leseSchluss(a, art)),
  };
  vorjahr?.unbekannteFelder();
  if (!vorjahr && l.hat("vorjahr") && l.roh("vorjahr") !== null) l.melde("„vorjahr“ gibt es nur bei Fonds mit Bestand am 1. Januar.");
  return wertpapier;
}

/** Freier Teil beim Steuerabzug der Bank, wie bei Privatpersonen (§ 43a Abs. 2 Satz 1 EStG) */
export function abzugspflichtig(betrag: Cent, fondsart: Wertpapier["fondsart"], jahr: number): Cent {
  const w = ladeWissen("wertpapiere", jahr);
  const frei = { aktienfonds: "steuerabzugFreistellungAktienfonds", mischfonds: "steuerabzugFreistellungMischfonds", immobilienfonds: "teilfreistellungImmobilienfonds", "auslands-immobilienfonds": "teilfreistellungAuslandsImmobilienfonds", "sonstiger-fonds": null }[fondsart ?? "sonstiger-fonds"];
  return betrag - (frei === null ? 0 : vomHundert(betrag, w.wert(frei)));
}

function leseBewegung(l: HoldingLeser, jahr: number, wertpapiere: ReadonlyMap<string, Wertpapier>): Depotbewegung {
  const art = l.auswahl("art", DEPOTBEWEGUNGEN);
  const basis = { datum: l.tag("datum"), wertpapier: l.text("wertpapier"), beleg: l.text("beleg") };
  if (jahrVon(basis.datum) !== jahr) l.melde(`„datum“ muss im Jahr ${jahr} liegen. Bei Kauf und Verkauf zählt der Handelstag.`);
  const w = wertpapiere.get(basis.wertpapier);
  if (!w) l.melde(`Das Wertpapier „${basis.wertpapier}“ fehlt in der Liste „wertpapiere“.`);
  const nurBei = (erlaubt: Wertpapierart): void => {
    if (w && w.art !== erlaubt) l.melde(`„${art}“ gibt es nur bei Wertpapieren der Art „${erlaubt}“.`);
  };
  const voll = (betrag: Cent): Cent => vomHundert(betrag, ladeWissen("ausschuettung", jahr).wert("kapitalertragsteuer"));
  switch (art) {
    case "kauf":
    case "verkauf": {
      const b = { ...basis, art, menge: menge(l, "menge"), kurswert: l.groesserNull("kurswert"), gebuehren: l.positiv("gebuehren"), stueckzinsen: w?.art === "anleihe" ? l.positiv("stueckzinsen") : 0 };
      if (art === "verkauf" && b.gebuehren > b.kurswert) l.melde("„gebuehren“ sind höher als „kurswert“. Das wird nicht unterstützt.");
      return b;
    }
    case "dividende": {
      nurBei("aktie");
      const betrag = l.groesserNull("betrag");
      if (w?.land === "DE") {
        const vorher = l.fehler.length;
        const abzug = leseSteuerabzug(l, jahr, voll(betrag), true, "25 % der Dividende");
        // Bei 0 ist oft der Nettobetrag eingetragen. Die Bank ginge trotzdem auf.
        if (abzug.kapitalertragsteuer === 0 && l.fehler.length === vorher && !l.jaNein("ohneSteuerabzug", false)) {
          l.melde("Deutsche Dividende ohne Kapitalertragsteuer. Normal behält die Bank 25 % ein. Ist „betrag“ die Dividende vor Steuern? Kam sie aus dem Einlagekonto, gehört sie nicht hierher (Frage „kapitalmassnahmen“). Nur wenn beides geprüft ist und wirklich nichts einbehalten wurde, \"ohneSteuerabzug\": true eintragen.");
        }
        return { ...basis, art, betrag, quellensteuer: 0, anrechenbar: 0, erstattungsanspruch: 0, seitEinemJahr: freiwillig(l, "seitEinemJahr"), ...abzug };
      }
      const quellensteuer = l.positiv("quellensteuer");
      const anrechenbar = l.positiv("anrechenbar");
      const erstattungsanspruch = l.positiv("erstattungsanspruch");
      const hoechstens = vomHundert(betrag, ladeWissen("wertpapiere", jahr).wert("quellensteuerHoechstens"));
      if (quellensteuer > betrag) l.melde("„quellensteuer“ ist höher als die Dividende. „betrag“ ist die Dividende vor allen Steuern.");
      if (anrechenbar + erstattungsanspruch > quellensteuer) l.melde("„anrechenbar“ und „erstattungsanspruch“ sind zusammen höher als die einbehaltene „quellensteuer“.");
      if (anrechenbar > hoechstens) l.melde(`„anrechenbar“ sind ${alsText(anrechenbar)}, mehr als 15 % der Dividende (${alsText(hoechstens)}). Das wird nicht unterstützt. Der anrechenbare Satz je Land steht in der Übersicht des BZSt, der Rest ist ein Erstattungsanspruch oder verloren.`);
      return { ...basis, art, betrag, quellensteuer, anrechenbar, erstattungsanspruch, seitEinemJahr: null, ...leseSteuerabzug(l, jahr, 0, true, "bei ausländischen Aktien einer GmbH oder UG behält die deutsche Bank nichts ein, § 43 Abs. 2 Satz 3 EStG") };
    }
    case "ausschuettung": {
      nurBei("fonds");
      const betrag = l.groesserNull("betrag");
      return { ...basis, art, betrag, ...leseSteuerabzug(l, jahr, voll(abzugspflichtig(betrag, w?.fondsart ?? null, jahr)), true, "25 % nach Abzug der Teilfreistellung für Privatpersonen") };
    }
    case "zinsen": {
      nurBei("anleihe");
      const betrag = l.groesserNull("betrag");
      return { ...basis, art, betrag, ...leseSteuerabzug(l, jahr, voll(betrag), false, "25 % der Zinsen, gezahlte Stückzinsen können sie mindern") };
    }
    case "quellensteuer-erstattung":
      nurBei("aktie");
      return { ...basis, art, betrag: l.groesserNull("betrag") };
    case "gebuehr":
      return { ...basis, art, betrag: l.groesserNull("betrag") };
  }
}

/** `laufend`: Der Bestand am 31.12. darf noch fehlen. */
export function leseDepot(l: HoldingLeser, jahr: number, laufend = false): Depot {
  const a = l.abschnitt("angaben", "depot, „angaben“");
  for (const [feld, text] of Object.entries(DEPOT_AUSSCHLUESSE)) if (a.antwort(feld)) a.melde(`${text} Das wird nicht unterstützt. Bitte an eine Steuerberatung wenden.`);
  a.unbekannteFelder();
  const wertpapiere = l.liste("wertpapiere", (w) => leseWertpapier(w, laufend));
  const namen = new Map(wertpapiere.map((w) => [w.name, w]));
  if (namen.size !== wertpapiere.length) l.melde("Ein Wertpapier steht mehrfach in der Liste „wertpapiere“. Jeder „name“ darf nur einmal vorkommen.");
  const depot = { wertpapiere, bewegungen: l.liste("bewegungen", (b) => leseBewegung(b, jahr, namen)) };
  l.unbekannteFelder();
  return depot;
}
