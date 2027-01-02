import { leseJson } from "../buchungen/json.ts";
import { Leser, istObjekt } from "../buchungen/lesen.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { leseBetrag } from "../gemeinsam/geld.ts";
import {
  type Bestaetigung, type CsvAngaben, DATUMSFORMATE, ERKLAERUNGEN_BUCHUNG, ERKLAERUNGEN_UMSATZ, type ExcelAngaben, KONTO_FORMAT, type Kontoangaben, VORZEICHEN, ZEICHENSAETZE,
} from "./format.ts";

const TRENNZEICHEN = { ";": ";", ",": ",", tab: "\t" } as const;

function texte(l: Leser, feld: string, leerErlaubt = false): string[] {
  if (!l.hat(feld)) return [];
  const roh = l.roh(feld);
  if (Array.isArray(roh) && roh.every((t): t is string => typeof t === "string" && (leerErlaubt || t.trim() !== ""))) return roh.map((t) => t.trim());
  l.melde(`„${feld}“ muss eine Liste von Texten sein.`);
  return [];
}

function objekte(l: Leser, feld: string): Leser[] {
  if (!l.hat(feld)) return [];
  const roh = l.roh(feld);
  if (Array.isArray(roh) && roh.every(istObjekt)) return roh.map((o, i) => new Leser(o, `${feld} Nr. ${i + 1}`, l.fehler));
  l.melde(`„${feld}“ muss eine Liste von Einträgen in geschweiften Klammern sein.`);
  return [];
}

function abschnitt(l: Leser, feld: string): Leser {
  const roh = l.hat(feld) ? l.roh(feld) : {};
  if (!istObjekt(roh)) l.melde(`„${feld}“ muss in geschweiften Klammern stehen.`);
  return l.unter(feld, istObjekt(roh) ? roh : {});
}

/** Kontostände dürfen im Minus sein, `betragOderNull` lässt das nicht zu. */
function stand(l: Leser, feld: string): number | null {
  if (!l.hat(feld)) return null;
  const roh = l.roh(feld);
  const cent = typeof roh === "string" ? leseBetrag(roh) : null;
  if (cent === null) l.melde(`„${feld}“ muss ein Betrag wie "1234,56" oder "-1234,56" sein.`);
  return cent;
}

/** Was CSV und Excel gemeinsam haben */
function leseSpalten(l: Leser): Omit<CsvAngaben, "zeichensatz" | "trennzeichen" | "datum" | "dezimalzeichen"> {
  const vorzeichen = l.auswahl("vorzeichen", VORZEICHEN);
  const s = abschnitt(l, "spalten");
  const noetig = (feld: string, ja: boolean): string | null => {
    if (ja) return s.text(feld);
    if (s.hat(feld)) s.melde(`„${feld}“ passt nicht zu "vorzeichen": "${vorzeichen}".`);
    return null;
  };
  const spalten = {
    buchungstag: s.text("buchungstag"),
    wertstellung: s.textOderNull("wertstellung"),
    betrag: noetig("betrag", vorzeichen !== "zwei-spalten"),
    sollHaben: noetig("sollHaben", vorzeichen === "soll-haben"),
    soll: noetig("soll", vorzeichen === "zwei-spalten"),
    haben: noetig("haben", vorzeichen === "zwei-spalten"),
    waehrung: s.textOderNull("waehrung"),
    name: s.textOderNull("name"),
    zweck: texte(s, "zweck"),
    gegenkonto: s.textOderNull("gegenkonto"),
    saldo: s.textOderNull("saldo"),
    status: s.textOderNull("status"),
  };
  s.unbekannteFelder();

  const w = abschnitt(l, "werte");
  const mitZeichen = vorzeichen === "soll-haben";
  const werte = {
    soll: mitZeichen ? w.text("soll") : "",
    haben: mitZeichen ? w.text("haben") : "",
    gebucht: spalten.status === null ? [] : texte(w, "gebucht", true),
    vorgemerkt: spalten.status === null ? [] : texte(w, "vorgemerkt", true),
  };
  if (mitZeichen && werte.soll === werte.haben) w.melde("„soll“ und „haben“ müssen verschieden sein.");
  if (spalten.status !== null && werte.gebucht.length === 0) w.melde("Zur Spalte „status“ gehört „gebucht“: die Werte, die gebuchte Umsätze kennzeichnen.");
  w.unbekannteFelder();

  // Ohne Spalte für die Währung muss der Mensch ausdrücklich sagen, dass alles in Euro ist.
  if (spalten.waehrung === null) l.auswahl("waehrung", ["EUR"]);
  else if (l.hat("waehrung")) l.melde("„waehrung“ nur angeben, wenn die Datei keine Spalte dafür hat.");

  return {
    konto: l.text("konto"),
    kopfzeile: l.ganzeZahl("kopfzeile", 1, 100),
    vorzeichen, spalten, werte,
    ignorieren: texte(l, "ignorieren"),
    schlusszeilen: l.hat("schlusszeilen") ? l.ganzeZahl("schlusszeilen", 0, 20) : 0,
    auszuege: objekte(l, "auszuege").map((a) => {
      const e = { datei: a.text("datei"), von: a.tag("von"), bis: a.tag("bis"), anfang: stand(a, "anfang"), ende: stand(a, "ende") };
      if (e.von > e.bis) a.melde("„von“ liegt nach „bis“.");
      if ((e.anfang === null) !== (e.ende === null)) a.melde("„anfang“ und „ende“ nur zusammen angeben.");
      a.unbekannteFelder();
      return e;
    }),
  };
}

function leseCsvAngaben(l: Leser): CsvAngaben {
  const ergebnis: CsvAngaben = {
    ...leseSpalten(l),
    zeichensatz: l.auswahl("zeichensatz", ZEICHENSAETZE),
    trennzeichen: TRENNZEICHEN[l.auswahl("trennzeichen", Object.keys(TRENNZEICHEN) as (keyof typeof TRENNZEICHEN)[])],
    datum: l.auswahl("datum", DATUMSFORMATE),
    dezimalzeichen: l.auswahl("dezimalzeichen", [",", "."]),
  };
  l.unbekannteFelder();
  return ergebnis;
}

function leseExcelAngaben(l: Leser): ExcelAngaben {
  const ergebnis: ExcelAngaben = {
    ...leseSpalten(l),
    blatt: l.textOderNull("blatt"),
    datum: l.hat("datum") ? l.auswahl("datum", DATUMSFORMATE) : null,
    dezimalzeichen: l.hat("dezimalzeichen") ? l.auswahl<CsvAngaben["dezimalzeichen"]>("dezimalzeichen", [",", "."]) : null,
  };
  l.unbekannteFelder();
  return ergebnis;
}

function leseBestaetigung(l: Leser): Bestaetigung | null {
  const umsaetze = texte(l, "umsaetze");
  const buchungen = texte(l, "buchungen");
  l.textOderNull("notiz");
  const erklaert = l.hat("erklaerung");
  if (l.hat("datumGeprueft") && (erklaert || umsaetze.length === 0 || buchungen.length === 0)) l.melde("„datumGeprueft“ gibt es nur zusammen mit „umsaetze“ und „buchungen“.");
  const datumGeprueft = l.jaNein("datumGeprueft", false);
  let ergebnis: Bestaetigung | null = null;
  if (!erklaert && umsaetze.length > 0 && buchungen.length > 0) ergebnis = { umsaetze, buchungen, erklaerung: null, datumGeprueft };
  else if (erklaert && umsaetze.length > 0 && buchungen.length === 0) ergebnis = { umsaetze, buchungen: [], erklaerung: l.auswahl("erklaerung", ERKLAERUNGEN_UMSATZ) };
  else if (erklaert && umsaetze.length === 0 && buchungen.length > 0) ergebnis = { umsaetze: [], buchungen, erklaerung: l.auswahl("erklaerung", ERKLAERUNGEN_BUCHUNG) };
  else l.melde("Entweder „umsaetze“ und „buchungen“ angeben, oder nur eines davon mit „erklaerung“.");
  l.unbekannteFelder();
  return ergebnis;
}

/** Liest die Datei mit Bankformat und Entscheidungen. Bei jedem Fehler wird abgebrochen. */
export function leseKontoangaben(json: string): Kontoangaben {
  const daten = leseJson(json);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Datei mit den Kontoangaben muss ein JSON-Objekt enthalten.");
  if (daten["format"] !== KONTO_FORMAT) throw new SteuernFehler(`Kontoangaben: Unbekanntes Format „${String(daten["format"])}“. Erwartet wird "format": "${KONTO_FORMAT}".`);
  const fehler: string[] = [];
  const l = new Leser(daten, "Kontoangaben", fehler);
  l.roh("format");
  const csv = l.hat("csv") ? leseCsvAngaben(abschnitt(l, "csv")) : null;
  const excel = l.hat("excel") ? leseExcelAngaben(abschnitt(l, "excel")) : null;
  const geschaeftskonten = texte(l, "geschaeftskonten");
  const bestaetigt = objekte(l, "bestaetigt").map(leseBestaetigung).filter((b) => b !== null);
  l.unbekannteFelder();
  for (const feld of ["umsaetze", "buchungen"] as const) {
    const alle = bestaetigt.flatMap((b): readonly string[] => b[feld]);
    for (const id of new Set(alle.filter((x, i) => alle.indexOf(x) !== i))) fehler.push(`Kontoangaben: „${id}“ steht in „bestaetigt“ mehrfach.`);
  }
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  return { csv, excel, geschaeftskonten, bestaetigt };
}
