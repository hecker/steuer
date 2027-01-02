import { type Tag, jahrVon } from "../gemeinsam/datum.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { FONDSARTEN } from "../holding/depot/format.ts";
import type { HoldingLeser } from "../holding/lesen.ts";
import { leseMenge } from "../krypto/menge.ts";
import { ANLAGE_KAP_INV_AUSSCHLUESSE, type Anteilspreis, type Fonds, type Fondsausschuettung, type Fondspreise, type FruehereVorabpauschale, VERSTEUERT } from "./fonds-format.ts";
import { MILLIONSTEL } from "./format.ts";
import { handel, leseWaehrung } from "./handel.ts";

export function leseFondsausschluesse(l: HoldingLeser): void {
  for (const [feld, text] of Object.entries(ANLAGE_KAP_INV_AUSSCHLUESSE)) {
    if (l.antwort(feld)) l.melde(`„${feld}“: ${text} Das wird nicht unterstützt. Bitte an eine Steuerberatung wenden.`);
  }
  l.unbekannteFelder();
}

/** Preis oder Ausschüttung für einen Anteil, mit dem Wechselkurs des Tages */
function leseJeAnteil(l: HoldingLeser): Anteilspreis {
  const roh = l.roh("jeAnteil");
  const menge = typeof roh === "string" ? leseMenge(roh) : null;
  if (menge === null) l.melde("„jeAnteil“ muss eine Zahl größer als 0 in Anführungszeichen sein, ohne Tausenderpunkt, z. B. \"101,2345\".");
  const { kurs, waehrung, kursText } = leseWaehrung(l);
  return { euro: ((menge ?? 1n) * BigInt(MILLIONSTEL)) / BigInt(kurs), anzeige: `${String(roh).replace(".", ",")} ${waehrung}${kursText === null ? "" : ` / ${kursText}`}` };
}

function lesePreise(l: HoldingLeser, jahr: number): Fondspreise {
  const preis = (feld: "preisAnfang" | "preisEnde"): Anteilspreis => {
    const p = l.abschnitt(feld, `vorjahr, ${feld}`);
    const ergebnis = leseJeAnteil(p);
    p.unbekannteFelder();
    return ergebnis;
  };
  const ergebnis = {
    anfang: preis("preisAnfang"), ende: preis("preisEnde"),
    ausschuettungen: l.liste("ausschuettungen", (a) => {
      const datum: Tag = a.tag("datum");
      if (jahrVon(datum) !== jahr - 1) a.melde(`Der Tag liegt nicht in ${jahr - 1}. Hier stehen die Ausschüttungen des Vorjahres je Anteil.`);
      return { datum, ...leseJeAnteil(a) };
    }),
  };
  l.unbekannteFelder();
  return ergebnis;
}

function leseAusschuettung(l: HoldingLeser, jahr: number): Fondsausschuettung {
  const datum = l.tag("datum");
  const [betrag, quellensteuer, erstattung] = [l.groesserNull("betrag"), l.positiv("quellensteuer"), l.positiv("erstattungsanspruch")];
  const w = leseWaehrung(l);
  if (jahrVon(datum) !== jahr) l.melde(`Der Tag liegt nicht in ${jahr}. Es zählt der Tag der Gutschrift.`);
  if (quellensteuer > betrag) l.melde("„quellensteuer“ ist höher als „betrag“. Der Betrag gehört vor Abzug der Steuer hierher.");
  if (erstattung > quellensteuer) l.melde("„erstattungsanspruch“ ist höher als „quellensteuer“.");
  return { datum, betrag: w.inEuro(betrag), quellensteuer: w.inEuro(quellensteuer), erstattungsanspruch: w.inEuro(erstattung), umrechnung: w.anzeige(betrag) };
}

const leseFruehere = (l: HoldingLeser, jahr: number, erstesJahr: number): FruehereVorabpauschale => ({
  jahr: l.ganzeZahl("jahr", erstesJahr, jahr - 2), betrag: l.positiv("betrag"), versteuert: l.auswahl("versteuert", VERSTEUERT),
});

export function leseFonds(l: HoldingLeser, jahr: number): Fonds {
  const erstesJahr = ladeWissen("anlage-kap-inv", jahr).wert("altanteile");
  const name = l.text("name");
  const isin = l.text("isin");
  if (isin !== "" && !/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(isin)) l.melde("„isin“ muss aus zwei Buchstaben und zehn weiteren Zeichen bestehen. Sie steht auf jeder Abrechnung.");
  const f: Fonds = {
    name, isin, fondsart: l.auswahl("fondsart", FONDSARTEN), nachweisFondsart: l.text("nachweisFondsart"),
    kaeufe: l.liste("kaeufe", (k) => {
      const h = handel(k, jahr);
      if (jahrVon(h.datum) < erstesJahr) k.melde(`Gekauft vor ${erstesJahr}: Für diese Fondsanteile gelten eigene Regeln (§ 56 InvStG). Das wird nicht unterstützt.`);
      return h;
    }),
    verkaeufe: l.liste("verkaeufe", (v) => handel(v, jahr)),
    ausschuettungen: l.liste("ausschuettungen", (a) => leseAusschuettung(a, jahr)),
    vorjahr: l.roh("vorjahr") === null ? null : lesePreise(l.abschnitt("vorjahr"), jahr),
    fruehereVorabpauschalen: l.liste("fruehereVorabpauschalen", (v) => leseFruehere(v, jahr, erstesJahr)),
  };
  if (f.kaeufe.length === 0) l.melde("„kaeufe“ ist leer. Nötig sind alle Käufe seit dem ersten, auch aus früheren Jahren.");
  const jahre = f.fruehereVorabpauschalen.map((v) => v.jahr);
  if (new Set(jahre).size !== jahre.length) l.melde("„fruehereVorabpauschalen“ nennt ein Jahr doppelt. Je Jahr gibt es einen Eintrag für alle Anteile zusammen.");
  return f;
}

export const fondspreiseInFremderWaehrung = (f: Fonds): boolean => f.vorjahr !== null && [f.vorjahr.anfang, f.vorjahr.ende, ...f.vorjahr.ausschuettungen].some((p) => p.anzeige.includes(" / "));

/** Steht irgendwo fremde Währung, braucht die Datei eine Quelle für die Kurse. */
export const fondsMitFremderWaehrung = (f: Fonds): boolean =>
  [...f.kaeufe, ...f.verkaeufe, ...f.ausschuettungen].some((x) => x.umrechnung !== null) || fondspreiseInFremderWaehrung(f);
