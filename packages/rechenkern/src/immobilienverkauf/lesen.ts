import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { type Tag, jahrVon, spaeterer, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { leseBetrag } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import {
  ERWERBSARTEN, type Erwerb, IMMOBILIENVERKAUF_AUSSCHLUESSE, IMMOBILIENVERKAUF_FORMAT, type Immobilienveraeusserung, type Immobilienverkaufsdatei, VERKAUFSNUTZUNGEN, OBJEKTARTEN, type Objektteil, UNENTGELTLICH, type Verkaufsobjekt,
} from "./format.ts";

/** Das Feld muss dastehen. null heißt bewusst: gibt es nicht. */
function oderNull<T>(l: HoldingLeser, feld: string, lies: (a: HoldingLeser) => T): T | null {
  if (!l.hat(feld)) {
    l.melde(`„${feld}“ fehlt. Gibt es das nicht, null eintragen.`);
    return null;
  }
  if (l.roh(feld) === null) return null;
  const a = l.abschnitt(feld);
  const ergebnis = lies(a);
  a.unbekannteFelder();
  return ergebnis;
}

function leseErwerb(l: HoldingLeser): Erwerb {
  const art = l.auswahl("art", ERWERBSARTEN);
  const e: Erwerb = {
    art, vertragAm: l.tag("vertragAm"), uebergangAm: l.tag("uebergangAm"), preis: l.positiv("preis"), nebenkosten: l.positiv("nebenkosten"), baukosten: l.positiv("baukosten"),
    fertigAm: null,
  };
  if (!l.hat("fertigAm")) l.melde("„fertigAm“ fehlt: der Tag, an dem ein neu gebautes Haus fertig war. War es beim Kauf schon da, null eintragen.");
  else if (l.roh("fertigAm") !== null) e.fertigAm = l.tag("fertigAm");
  l.unbekannteFelder();
  if (e.uebergangAm < e.vertragAm) l.melde("„uebergangAm“ liegt vor „vertragAm“. Wer schon vorher eingezogen ist, trägt hier trotzdem frühestens den Tag des Vertrags ein.");
  if (art === "entnahme" && e.uebergangAm !== e.vertragAm) l.melde("Bei einer Entnahme gibt es nur einen Tag. Trag ihn bei „vertragAm“ und „uebergangAm“ ein.");
  if (e.fertigAm !== null && e.fertigAm < e.vertragAm) l.melde("„fertigAm“ liegt vor dem Kauf. Dann war das Haus schon da: null eintragen.");
  if (e.fertigAm !== null && e.baukosten === 0) l.melde("Nach dem Kauf wurde gebaut, aber „baukosten“ ist 0,00.");
  return e;
}

/** Ab hier zählt die Nutzung: Übergang oder Fertigstellung (§ 23 Abs. 1 Satz 1 Nr. 1 Satz 3 EStG, BMF-Schreiben Rz. 25) */
export const nutzungsbeginn = (e: Erwerb): Tag => spaeterer(e.uebergangAm, e.fertigAm ?? e.uebergangAm);

function leseTeil(l: HoldingLeser, beginn: Tag): Objektteil {
  const name = l.text("name");
  const roh = l.roh("flaeche");
  const flaeche = typeof roh === "string" ? leseBetrag(roh) ?? 0 : 0;
  if (flaeche <= 0) l.melde("„flaeche“ muss eine Fläche in m² mit zwei Nachkommastellen sein, z. B. \"84,50\".");
  const abschreibung = l.positiv("abschreibung");
  const nutzung = l.liste("nutzung", (n) => ({ ab: n.tag("ab"), art: n.auswahl("art", VERKAUFSNUTZUNGEN) }));
  nutzung.forEach((n, i) => {
    const vorher = nutzung[i - 1];
    if (vorher && n.ab <= vorher.ab) l.melde(`„nutzung“ Nr. ${i + 1}: Der ${tagAlsText(n.ab)} liegt nicht nach der Zeit davor. Bitte nach Zeit ordnen.`);
    if (n.art === "arbeitszimmer-selbstaendig") l.melde("Nicht unterstützt: ein häusliches Arbeitszimmer von Selbständigen. Ob es wie Wohnraum zählt, ist nur für Angestellte und andere Überschusseinkünfte entschieden (BFH, IX R 27/19), und es kann zum Betrieb gehören. Bitte an eine Steuerberatung wenden.");
  });
  if (nutzung.length === 0) l.melde("„nutzung“ ist leer. Nenn jede Nutzung mit ihrem ersten Tag.");
  else if (nutzung[0]?.ab !== beginn) l.melde(`„nutzung“ muss am ${tagAlsText(beginn)} beginnen, dem Tag des Übergangs oder der Fertigstellung. Stand der Teil zuerst leer, gehört „leer-vor-einzug“ oder „leer“ hinein.`);
  return { name, flaeche, abschreibung, nutzung };
}

function leseVerkauf(l: HoldingLeser, jahr: number): Immobilienveraeusserung {
  const v: Immobilienveraeusserung = {
    vertragAm: l.tag("vertragAm"), uebergangAm: l.tag("uebergangAm"), gezahltAm: l.tag("gezahltAm"), preis: l.groesserNull("preis"),
    kosten: l.liste("kosten", (k) => {
      if (!k.hat("teil")) k.melde("„teil“ fehlt: der Name des Teils, den die Kosten allein betreffen, oder null für das ganze Objekt.");
      return { was: k.text("was"), betrag: k.positiv("betrag"), teil: k.roh("teil") === null || !k.hat("teil") ? null : k.text("teil") };
    }),
  };
  if (v.uebergangAm < v.vertragAm) l.melde("„uebergangAm“ liegt vor „vertragAm“.");
  if (jahrVon(v.gezahltAm) !== jahr) l.melde(`Der Kaufpreis kommt am ${tagAlsText(v.gezahltAm)}, die Datei ist für ${jahr}. Versteuert wird in dem Jahr, in dem das Geld kommt (§ 11 Abs. 1 EStG). Setz „jahr“ auf ${jahrVon(v.gezahltAm)}.`);
  return v;
}

export function leseObjekt(l: HoldingLeser, jahr: number, heute: Tag): Verkaufsobjekt {
  const objekt = l.text("objekt");
  const art = l.auswahl("art", OBJEKTARTEN);
  const a = l.abschnitt("anteil");
  const anteil = { zaehler: a.ganzeZahl("zaehler", 1, 10_000), nenner: a.ganzeZahl("nenner", 1, 10_000) };
  a.unbekannteFelder();
  if (anteil.zaehler > anteil.nenner) l.melde("„anteil“ ist größer als 1.");
  const erwerb = leseErwerb(l.abschnitt("erwerb"));
  const unentgeltlich = oderNull(l, "unentgeltlich", (u) => ({ art: u.auswahl("art", UNENTGELTLICH), am: u.tag("am") }));
  const beginn = nutzungsbeginn(erwerb);
  const teile = l.liste("teile", (t) => leseTeil(t, beginn));
  const scheidung = oderNull(l, "scheidung", (s) => ({ trennungAm: s.tag("trennungAm") }));
  const verkauf = oderNull(l, "verkauf", (v) => leseVerkauf(v, jahr));
  const ende = verkauf?.uebergangAm ?? heute;
  const letzter = verkauf?.vertragAm ?? heute;

  if (erwerb.vertragAm > letzter) l.melde("Der Verkauf liegt vor dem Erwerb. Das wird nicht unterstützt.");
  if (unentgeltlich && (unentgeltlich.am < erwerb.vertragAm || unentgeltlich.am > letzter)) l.melde("„unentgeltlich“: Der Tag muss zwischen dem letzten Kauf und deinem Verkauf liegen.");
  if (erwerb.fertigAm !== null && erwerb.fertigAm > ende) l.melde("„fertigAm“ liegt nach dem Verkauf. Ein Verkauf vor der Fertigstellung wird nicht unterstützt.");
  if (art === "grundstueck" && (teile.length > 0 || erwerb.fertigAm !== null || scheidung)) l.melde("Ein unbebautes Grundstück kann nicht selbst bewohnt sein (BMF-Schreiben Rz. 19). „teile“ ist dann [], „fertigAm“ und „scheidung“ sind null.");
  const namen = teile.map((t) => t.name);
  if (new Set(namen).size < namen.length) l.melde("Zwei Teile haben denselben Namen.");
  for (const t of teile) if (t.nutzung.some((n) => n.ab > ende)) l.melde(`„${t.name}“: Eine Nutzung beginnt erst nach dem ${tagAlsText(ende)}.`);
  for (const k of verkauf?.kosten ?? []) if (k.teil !== null && !namen.includes(k.teil)) l.melde(`„kosten“: Den Teil „${k.teil}“ gibt es nicht.`);
  if (scheidung && (scheidung.trennungAm <= beginn || scheidung.trennungAm > letzter)) l.melde("„trennungAm“ muss nach dem Beginn der Nutzung und vor dem Verkauf liegen.");
  return { objekt, art, anteil, erwerb, unentgeltlich, teile, scheidung, verkauf };
}

export function leseImmobilienverkauf(inhalt: string, heute: Tag): Immobilienverkaufsdatei {
  const daten = leseJson(inhalt);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Immobilienverkaufsdatei muss ein JSON-Objekt sein.");
  if (daten["format"] !== IMMOBILIENVERKAUF_FORMAT) throw new SteuernFehler(`Immobilienverkaufsdatei: „format“ muss "${IMMOBILIENVERKAUF_FORMAT}" sein.`);
  const fehler: string[] = [];
  const l = new HoldingLeser(daten, "Immobilienverkaufsdatei", fehler);
  l.roh("format");
  const jahr = l.ganzeZahl("jahr", 2000, 2100);
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  const grenze = ladeWissen("immobilienverkauf", jahr).wert("objektgrenze"); // bricht bei einem Jahr ohne Wissen ab

  const d: Immobilienverkaufsdatei = {
    name: l.text("name"), jahr, andereVeraeusserungen: l.betrag("andereVeraeusserungen"), objekteInFuenfJahren: l.ganzeZahl("objekteInFuenfJahren", 0, 1000),
    objekte: l.liste("objekte", (o) => leseObjekt(o, jahr, heute)),
  };
  if (d.objekte.length === 0) l.melde("„objekte“ ist leer.");
  const namen = d.objekte.map((o) => o.objekt);
  if (new Set(namen).size < namen.length) l.melde("Zwei Objekte haben denselben Namen.");
  if (d.objekteInFuenfJahren > grenze) l.melde(`Nicht unterstützt: ${d.objekteInFuenfJahren} Objekte in fünf Jahren. Mehr als ${grenze} gelten in der Regel als gewerblicher Grundstückshandel, dann sind alle Gewinne steuerpflichtig, auch die der ersten ${grenze}, und die Zehnjahresfrist hilft nicht (BMF-Schreiben vom 26.03.2004, Tz. 5). Ob das bei dir so ist, muss eine Steuerberatung klären.`);

  const a = l.abschnitt("ausschluss");
  for (const [frage, text] of Object.entries(IMMOBILIENVERKAUF_AUSSCHLUESSE)) if (a.antwort(frage)) fehler.push(`Nicht unterstützt: ${text} Bitte an eine Steuerberatung wenden.`);
  a.unbekannteFelder();
  l.unbekannteFelder();
  if (fehler.length > 0) throw new SteuernFehler([...new Set(fehler)]);
  return d;
}
