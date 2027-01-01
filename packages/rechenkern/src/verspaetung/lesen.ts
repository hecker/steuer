import { leseZugangsweg } from "../bescheid/lesen.ts";
import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { type Tag, jahrVon, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { alsText } from "../gemeinsam/geld.ts";
import { ladeWissen, unterstuetzteJahre } from "../gemeinsam/wissen.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import { gesetzlicheFrist } from "./monate.ts";
import {
  ERKLAERUNGEN, type Erklaerungssteuer, FRISTARTEN, type Fristart, GROESSEN, type SpaeteZahlung, VERSPAETUNG_AUSSCHLUESSE, VERSPAETUNG_FORMAT, type VerspaetungBescheid,
  type Verspaetungsdatei, type VerspaeteteErklaerung, type VerspaeteteOffenlegung, ZAHLUNGSSTEUERN, type Zahlungssteuer,
} from "./format.ts";

const ERSTER_STICHTAG = "2022-12-31";

/** Ein Tag, der schon war. null heißt ausdrücklich: noch nicht geschehen. */
function vergangen(l: HoldingLeser, feld: string, heute: Tag): Tag {
  const t = l.tag(feld);
  if (t > heute) l.melde(`„${feld}“ (${tagAlsText(t)}) liegt in der Zukunft. Ist es noch nicht geschehen, null eintragen.`);
  return t;
}
function vergangenOderNull(l: HoldingLeser, feld: string, heute: Tag): Tag | null {
  if (!l.hat(feld)) l.melde(`„${feld}“ fehlt. Ist es noch nicht geschehen, null eintragen.`);
  else if (l.roh(feld) !== null) return vergangen(l, feld, heute);
  return null;
}
/** null muss ausdrücklich dastehen, damit ein vergessener Abschnitt auffällt. */
function abschnittOderNull(l: HoldingLeser, feld: string): HoldingLeser | null {
  if (!l.hat(feld)) l.melde(`„${feld}“ fehlt. Gibt es das nicht, null eintragen.`);
  else if (l.roh(feld) !== null) return l.abschnitt(feld);
  return null;
}

function leseBescheidangaben(l: HoldingLeser, heute: Tag): VerspaetungBescheid | null {
  const vorher = l.fehler.length;
  const bescheiddatum = vergangen(l, "bescheiddatum", heute);
  if (l.fehler.length > vorher) return null;
  ladeWissen("bescheid", jahrVon(bescheiddatum)); // Ein Jahr ohne Regeln bricht hier ab.
  const weg = l.abschnitt("bekanntgabe");
  const zugangsweg = leseZugangsweg(weg, bescheiddatum);
  if (zugangsweg) weg.unbekannteFelder();
  const rest = {
    rechtsbehelfsbelehrung: l.antwort("rechtsbehelfsbelehrung"), geschaetzt: l.antwort("geschaetzt"), vorbehalt: l.antwort("vorbehalt"),
    einspruchAm: vergangenOderNull(l, "einspruchAm", heute),
  };
  if (rest.einspruchAm !== null && rest.einspruchAm < bescheiddatum) l.melde("„einspruchAm“ liegt vor dem Datum des Bescheids.");
  l.unbekannteFelder();
  return zugangsweg && { bescheiddatum, zugangsweg, ...rest };
}

/** Fristen vom Finanzamt, die es nach dem Gesetz nicht geben kann */
function pruefeFristBis(l: HoldingLeser, jahr: number, fristart: Fristart, fristBis: Tag): void {
  const w = ladeWissen("verspaetung", jahr);
  const allein = gesetzlicheFrist(w, jahr, false);
  const beraten = gesetzlicheFrist(w, jahr, true);
  if (fristart === "angeordnet") {
    if (fristBis < allein.rechnerisch) l.melde(`„fristBis“ liegt vor der gesetzlichen Frist (${tagAlsText(allein.ende)}). Früher darf das Finanzamt die Erklärung nicht verlangen (§ 149 Abs. 4 Satz 6 AO). Bitte das Schreiben prüfen.`);
    else if (fristBis >= beraten.rechnerisch) l.melde(`„angeordnet“ gibt es nur vor dem ${tagAlsText(beraten.rechnerisch)}. Danach gilt ohnehin die Frist mit Steuerberatung: dann „steuerberatung“.`);
  } else if (fristBis <= allein.ende) {
    l.melde(fristart === "verlaengert" ? `„fristBis“ liegt nicht nach der gesetzlichen Frist (${tagAlsText(allein.ende)}). Das ist keine Verlängerung. Gab es keine, dann „gesetzlich“.`
      : `„aufgefordert“ meint nur eine Aufforderung nach dem Ende der gesetzlichen Frist (${tagAlsText(allein.ende)}, § 152 Abs. 5 Satz 3 AO). Kam sie vorher, dann „gesetzlich“.`);
  }
}

function leseErklaerung(l: HoldingLeser, heute: Tag): VerspaeteteErklaerung {
  const steuer = l.auswahl("steuer", Object.keys(ERKLAERUNGEN) as Erklaerungssteuer[]);
  const jahre = unterstuetzteJahre("verspaetung");
  const jahr = l.ganzeZahl("jahr", Math.min(...jahre), Math.max(...jahre));
  const fristart = l.auswahl("frist", FRISTARTEN);
  let abgabepflicht: boolean | null = null;
  if (!l.hat("abgabepflicht")) l.melde("„abgabepflicht“ fehlt. Musstest du diese Erklärung abgeben? true oder false, und null, wenn es nicht geklärt ist.");
  else if (l.roh("abgabepflicht") !== null) abgabepflicht = l.antwort("abgabepflicht");
  if (abgabepflicht !== true && (fristart === "angeordnet" || fristart === "aufgefordert")) l.melde("Fordert das Finanzamt eine Erklärung an, ist die Abgabe Pflicht (§ 149 Abs. 1 Satz 2 AO). Dann „abgabepflicht“: true.");
  if (abgabepflicht === false && fristart === "verlaengert") l.melde("Ohne Pflicht zur Abgabe gibt es keine Frist, die verlängert werden kann. Bitte klären, ob die Abgabe Pflicht war. Wenn nicht, dann „gesetzlich“.");
  let fristBis: Tag | null = null;
  if (fristart === "gesetzlich" || fristart === "steuerberatung") {
    if (l.hat("fristBis")) l.melde(`„fristBis“ gibt es nicht bei „${fristart}“. Diesen Tag rechnet das Programm.`);
  } else {
    fristBis = l.tag("fristBis");
    if (jahre.includes(jahr)) pruefeFristBis(l, jahr, fristart, fristBis);
  }
  const eingegangenAm = vergangenOderNull(l, "eingegangenAm", heute);
  if (eingegangenAm !== null && eingegangenAm <= `${jahr}-12-31`) l.melde("„eingegangenAm“ liegt vor dem Ende des Steuerjahres.");

  const messbetrag = steuer === "gewerbesteuermessbetrag";
  let festgesetzt = null, vorauszahlungen = 0, abzugsbetraege = 0, vorabGezahlt = false;
  if (messbetrag) {
    for (const feld of ["festgesetzt", "vorauszahlungen", "abzugsbetraege", "vorabGezahlt"]) if (l.hat(feld)) l.melde(`„${feld}“ beim Messbetrag weglassen. Der Zuschlag hängt nicht von der Höhe ab, und gezahlt wird an die Gemeinde.`);
  } else {
    if (!l.hat("festgesetzt")) l.melde("„festgesetzt“ fehlt. Ist die Steuer noch nicht bekannt, null eintragen.");
    else if (l.roh("festgesetzt") !== null) festgesetzt = steuer === "umsatzsteuer" ? l.betrag("festgesetzt") : l.positiv("festgesetzt");
    vorauszahlungen = steuer === "umsatzsteuer" ? l.betrag("vorauszahlungen") : l.positiv("vorauszahlungen");
    if (steuer === "umsatzsteuer") {
      if (l.hat("abzugsbetraege")) l.melde("„abzugsbetraege“ gibt es nicht bei der Umsatzsteuer. Die Vorsteuer steckt schon in „festgesetzt“.");
    } else abzugsbetraege = l.positiv("abzugsbetraege");
    vorabGezahlt = l.antwort("vorabGezahlt");
  }

  const b = abschnittOderNull(l, "bescheid");
  const bescheid = b && leseBescheidangaben(b, heute);
  if (bescheid) {
    if (bescheid.bescheiddatum <= `${jahr}-12-31`) l.melde("Der Bescheid ist vor dem Ende des Steuerjahres datiert. Bitte prüfen.");
    if (bescheid.geschaetzt && abgabepflicht === false) l.melde("Das Finanzamt hat geschätzt, geht also von einer Pflicht zur Abgabe aus. Bitte klären, ob du abgeben musstest. Bis dahin „abgabepflicht“: null.");
    if (eingegangenAm === null && !bescheid.geschaetzt) l.melde("Es gibt einen Bescheid, aber keine Erklärung und keine Schätzung. Steht im Bescheid „geschätzt“ oder „§ 162 AO“? Dann „geschaetzt“: true.");
    if (eingegangenAm !== null && eingegangenAm > bescheid.bescheiddatum && !bescheid.geschaetzt) l.melde("„eingegangenAm“ liegt nach dem Bescheid. Ohne Schätzung passt das nicht zusammen. Bitte beide Tage prüfen.");
    if (steuer === "umsatzsteuer" && !bescheid.geschaetzt) l.melde("Bei der Umsatzsteuer setzt schon deine Jahreserklärung die Steuer fest. Weicht ein späterer Bescheid davon ab, ändert er sie. Das wird nicht unterstützt.");
    if (!messbetrag && festgesetzt === null) l.melde("Mit Bescheid ist „festgesetzt“ nötig: der Betrag aus dem Bescheid, bei einer Schätzung der geschätzte.");
  }
  return { steuer, jahr, abgabepflicht, fristart, fristBis, eingegangenAm, festgesetzt, vorauszahlungen, abzugsbetraege, vorabGezahlt, bescheid };
}

function leseZahlung(l: HoldingLeser, heute: Tag): SpaeteZahlung {
  const steuer = l.auswahl("steuer", Object.keys(ZAHLUNGSSTEUERN) as Zahlungssteuer[]);
  const betrag = l.groesserNull("betrag");
  const faelligAm = l.tag("faelligAm");
  const grundlage = l.auswahl("grundlage", ["bescheid", "anmeldung"]);
  let angemeldetAm: Tag | null = null;
  if (grundlage === "anmeldung") {
    if (steuer !== "umsatzsteuer" && steuer !== "lohnsteuer") l.melde("„anmeldung“ gibt es nur bei Umsatzsteuer und Lohnsteuer.");
    angemeldetAm = vergangen(l, "angemeldetAm", heute);
  } else if (l.hat("angemeldetAm")) l.melde("„angemeldetAm“ gibt es nur bei „anmeldung“.");
  const weg = l.auswahl("weg", ["ueberweisung", "lastschrift"]);
  let mandatRechtzeitig: boolean | null = null;
  if (weg === "lastschrift") mandatRechtzeitig = l.antwort("mandatRechtzeitig");
  else if (l.hat("mandatRechtzeitig")) l.melde("„mandatRechtzeitig“ gibt es nur bei „lastschrift“.");
  const gezahltAm = vergangenOderNull(l, "gezahltAm", heute);
  if (weg === "lastschrift" && gezahltAm === null) l.melde("Bei „lastschrift“ muss das Geld schon abgebucht sein. Wurde es nicht abgebucht, ist die Steuer noch offen: dann „ueberweisung“ und null.");
  return { steuer, betrag, faelligAm, grundlage, angemeldetAm, weg, mandatRechtzeitig, gezahltAm };
}

function leseOffenlegung(l: HoldingLeser, heute: Tag): VerspaeteteOffenlegung {
  const w = ladeWissen("verspaetung", Math.max(...unterstuetzteJahre("verspaetung")));
  const stichtag = vergangen(l, "stichtag", heute);
  if (stichtag < ERSTER_STICHTAG) l.melde(`Stichtage vor dem ${tagAlsText(ERSTER_STICHTAG)} werden nicht unterstützt.`);
  const groesse = l.auswahl("groesse", GROESSEN);
  const offengelegtAm = vergangenOderNull(l, "offengelegtAm", heute);
  const a = abschnittOderNull(l, "androhung");
  const androhung = a && { zugestelltAm: vergangen(a, "zugestelltAm", heute), betrag: a.positiv("betrag") };
  a?.unbekannteFelder();
  const [von, bis] = [w.wert("ordnungsgeldMindest"), w.wert("ordnungsgeldHoechst")];
  if (androhung && (androhung.betrag < von || androhung.betrag > bis)) a?.melde(`„betrag“ muss zwischen ${alsText(von)} und ${alsText(bis)} liegen. Gemeint ist das angedrohte Ordnungsgeld, nicht die Kosten.`);
  const f = abschnittOderNull(l, "festsetzung");
  const festsetzung = f && { datum: vergangen(f, "datum", heute), zugestelltAm: vergangen(f, "zugestelltAm", heute) };
  f?.unbekannteFelder();
  if (festsetzung && festsetzung.zugestelltAm < festsetzung.datum) l.melde("Die Festsetzung ist vor ihrem Datum zugestellt. Bitte prüfen.");
  if (festsetzung && !androhung) l.melde("Vor einem Ordnungsgeld kommt immer eine Androhung. Bitte „androhung“ ausfüllen.");
  if (festsetzung && androhung && festsetzung.datum <= androhung.zugestelltAm) l.melde("Die Festsetzung liegt vor der Androhung. Bitte prüfen.");
  if (offengelegtAm !== null && offengelegtAm <= stichtag) l.melde("„offengelegtAm“ liegt vor dem Stichtag.");
  l.unbekannteFelder();
  return { stichtag, groesse, offengelegtAm, androhung, festsetzung };
}

/** Liest und prüft die Datei. Bei jedem Fehler wird abgebrochen. */
export function leseVerspaetung(json: string, heute: Tag): Verspaetungsdatei {
  const daten = leseJson(json);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Datei muss ein JSON-Objekt enthalten.");
  if (daten["format"] !== VERSPAETUNG_FORMAT) throw new SteuernFehler(`Unbekanntes Format „${String(daten["format"])}“. Erwartet wird "format": "${VERSPAETUNG_FORMAT}".`);
  const fehler: string[] = [];
  const l = new HoldingLeser(daten, "Datei", fehler);
  l.roh("format");
  const name = l.text("name");
  const erklaerungen = l.liste("erklaerungen", (e) => leseErklaerung(e, heute));
  const zahlungen = l.liste("zahlungen", (z) => leseZahlung(z, heute));
  const o = abschnittOderNull(l, "offenlegung");
  const offenlegung = o && leseOffenlegung(o, heute);
  const doppelt = erklaerungen.map((e) => `${ERKLAERUNGEN[e.steuer]} ${e.jahr}`).filter((s, i, alle) => alle.indexOf(s) !== i);
  for (const s of new Set(doppelt)) l.melde(`„${s}“ steht doppelt in „erklaerungen“.`);
  if (erklaerungen.length + zahlungen.length === 0 && !offenlegung) l.melde("Die Datei ist leer. Gebraucht wird mindestens eine Erklärung, eine Zahlung oder eine Offenlegung.");
  const a = l.abschnitt("ausschluss");
  for (const [frage, text] of Object.entries(VERSPAETUNG_AUSSCHLUESSE)) if (a.antwort(frage)) fehler.push(`Nicht unterstützt: ${text}`);
  a.unbekannteFelder();
  l.unbekannteFelder();
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  return { name, erklaerungen, zahlungen, offenlegung };
}
