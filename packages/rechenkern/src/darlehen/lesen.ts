import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { type Tag, monatsende, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { alsText } from "../gemeinsam/geld.ts";
import { leseVerzicht } from "../gmbh/lesen.ts";
import { ZINSMETHODEN } from "../holding/format.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import {
  BEHERRSCHUNG, DARLEHENSFAELLE, ENDGUELTIGE_AUSFAELLE, DARLEHENSFORMAT, DARLEHENSVERTRAG_AUSSCHLUESSE, type Darlehensdatei, type Darlehensfall, type DarlehenAusschluss, PERSONEN, RHYTHMUS_MONATE, type Rueckzahlung, TILGUNGSARTEN, ZAHLUNGSFAEHIG,
} from "./format.ts";

/** Ein Feld, das null sein darf, aber nicht fehlen. */
function oderNull<T>(l: HoldingLeser, feld: string, lies: () => T, sonst: string): T | null {
  if (!l.hat(feld)) {
    l.melde(`„${feld}“ fehlt. ${sonst}`);
    return null;
  }
  return l.roh(feld) === null ? null : lies();
}

function leseRueckzahlung(l: HoldingLeser, zinslos: boolean): Rueckzahlung {
  const art = l.auswahl("art", TILGUNGSARTEN);
  const rhythmus = l.auswahl("rhythmus", Object.keys(RHYTHMUS_MONATE) as (keyof typeof RHYTHMUS_MONATE)[]);
  const ende = oderNull(l, "ende", () => l.tag("ende"), "Trag den Tag der letzten Zahlung ein, bei unbestimmter Zeit null.");
  let ersteZahlung: Tag | null = null;
  let immerMonatsende = false;
  if (rhythmus !== "ende") {
    ersteZahlung = l.tag("ersteZahlung");
    if (ersteZahlung === monatsende(ersteZahlung) && !ersteZahlung.endsWith("-31")) {
      if (l.hat("immerMonatsende")) immerMonatsende = l.antwort("immerMonatsende");
      else l.melde(`„immerMonatsende“ fehlt. Die erste Zahlung ist am Monatsende. true: alle Zahlungen sind am letzten Tag des Monats. false: immer am ${ersteZahlung.slice(8)}.`);
    } else if (l.hat("immerMonatsende")) immerMonatsende = l.antwort("immerMonatsende");
    if (immerMonatsende && ersteZahlung !== monatsende(ersteZahlung)) l.melde("„immerMonatsende“ passt nicht zu „ersteZahlung“.");
    if (ende !== null && ende < ersteZahlung) l.melde("„ende“ liegt vor „ersteZahlung“.");
  }
  let betrag: number | null = null;
  if (art !== "endfaellig") {
    if (rhythmus === "ende") l.melde("Mit Tilgung oder Raten braucht „rhythmus“ monat, quartal, halbjahr oder jahr.");
    if (l.hat("betrag")) betrag = l.groesserNull("betrag");
    else if (ende === null) l.melde("„betrag“ oder „ende“ fehlt. Ohne beides steht die Rückzahlung nicht fest.");
  } else if (zinslos && rhythmus !== "ende") l.melde("Ohne Zinsen und mit Rückzahlung in einer Summe ist „rhythmus“ \"ende\".");
  l.unbekannteFelder();
  return { art, rhythmus, ersteZahlung, immerMonatsende, ende, betrag };
}

/** Abschnitte aus dem Befehl „darlehenskrise“. Sie fehlen meistens. */
function leseKrise(l: HoldingLeser): Pick<Darlehensdatei, "verzicht" | "zinsverzicht" | "zinspause" | "ausfall"> {
  const wenn = <T>(feld: string, lies: (a: HoldingLeser) => T): T | null => (l.hat(feld) && l.roh(feld) !== null ? lies(l.abschnitt(feld)) : null);
  return {
    verzicht: wenn("verzicht", (a) => leseVerzicht(a, null)),
    zinsverzicht: wenn("zinsverzicht", (a) => leseVerzicht(a, null, true)),
    zinspause: wenn("zinspause", (a) => {
      const p = { datum: a.tag("datum"), von: a.tag("von"), bis: oderNull(a, "bis", () => a.tag("bis"), "Trag den letzten Tag ohne Zinsen ein, null wenn der Verzicht bis auf Weiteres gilt.") };
      if (p.von < p.datum) a.melde("„von“ liegt vor „datum“. Zinsen bis zum Tag des Verzichts sind schon entstanden und gehören unter „zinsverzicht“.");
      if (p.bis !== null && p.bis < p.von) a.melde("„bis“ liegt vor „von“.");
      a.unbekannteFelder();
      return p;
    }),
    ausfall: wenn("ausfall", (a) => {
      const x = { datum: a.tag("datum"), grund: a.auswahl("grund", ENDGUELTIGE_AUSFAELLE), betrag: a.groesserNull("betrag"), paragraf17: a.positiv("paragraf17"), paragraf20: a.positiv("paragraf20"), zaehltNicht: a.positiv("zaehltNicht") };
      if (x.paragraf17 + x.paragraf20 + x.zaehltNicht !== x.betrag) a.melde("„paragraf17“, „paragraf20“ und „zaehltNicht“ ergeben zusammen nicht „betrag“.");
      a.unbekannteFelder();
      return x;
    }),
  };
}

/** Passt der Eintrag aus „darlehenskrise“ zu diesem Darlehen? Die Zinsen prüft erst die Rechnung. */
function pruefeKrise(l: HoldingLeser, d: Darlehensdatei, heute: Tag): void {
  const { verzicht, zinsverzicht, zinspause, ausfall, rueckzahlung: { art } } = d;
  const zahlungen = d.zahlungen ?? [];
  const offenAm = (t: Tag): number => d.auszahlungen.filter((a) => a.datum <= t).reduce((s, a) => s + a.betrag, 0) - zahlungen.filter((z) => z.datum <= t).reduce((s, z) => s + z.tilgung, 0);
  for (const [feld, e] of Object.entries({ verzicht, zinsverzicht, zinspause, ausfall })) {
    if (e === null) continue;
    if (d.fall !== "an-gesellschaft" || (feld !== "ausfall" && d.gesellschaft?.person !== "gesellschafter")) l.melde(feld === "ausfall" ? "„ausfall“ geht nur bei einem Darlehen an eine GmbH oder UG." : `„${feld}“ geht nur, wenn ein Gesellschafter ${feld === "verzicht" ? "auf das Darlehen an seine Gesellschaft" : "bei dem Darlehen an seine Gesellschaft auf Zinsen"} verzichtet.`);
    if (d.zahlungen === null) l.melde(`Mit „${feld}“ müssen unter „zahlungen“ die echten Zahlungen stehen, [] wenn nichts gezahlt wurde.`);
    if (e.datum > heute) l.melde(`„${feld}“ liegt in der Zukunft. Trag ${feld === "zinspause" ? "sie" : "ihn"} erst ein, wenn ${feld === "ausfall" ? "er feststeht" : "der Verzicht unterschrieben ist"}. Was ${feld === "zinspause" ? "sie" : "er"} bedeuten würde, zeigt der Befehl „darlehenskrise“.`);
    if (feld.startsWith("zins") && d.zinssatz === 0) l.melde(`„${feld}“ passt nicht: Das Darlehen hat keine Zinsen.`);
  }
  if (verzicht) {
    const offen = offenAm(verzicht.datum);
    if (verzicht.betrag > offen) l.melde(`„verzicht“: Am ${tagAlsText(verzicht.datum)} sind nur noch ${alsText(Math.max(offen, 0))} offen.`);
    else if (verzicht.betrag < offen && art !== "endfaellig") l.melde("„verzicht“ betrifft nur einen Teil des Darlehens, und es gibt Tilgung oder Raten. Wie sie danach weitergehen, steht im Vertrag. Das wird nicht unterstützt.");
    if (d.auszahlungen.some((a) => a.datum > verzicht.datum)) l.melde("Nach dem Verzicht wurde noch Geld ausgezahlt. Das ist ein neues Darlehen und gehört in eine eigene Datei.");
  }
  if (ausfall) {
    const offen = offenAm(ausfall.datum);
    if (verzicht) l.melde("„verzicht“ und „ausfall“ gehen nicht zusammen. Wie der Verlust sich dann verteilt, rechnet das Programm nicht.");
    if (zinspause && zinspause.von > ausfall.datum) l.melde("„zinspause“ beginnt nach dem Ausfall. Ab dem Ausfall rechnet das Programm ohnehin keine Zinsen mehr.");
    if (zinsverzicht && zinsverzicht.datum > ausfall.datum) l.melde("„zinsverzicht“ liegt nach dem Ausfall. Das wird nicht unterstützt.");
    if (ausfall.betrag > offen) l.melde(`„ausfall“: Am ${tagAlsText(ausfall.datum)} sind nur noch ${alsText(Math.max(offen, 0))} offen.`);
    if (d.auszahlungen.some((a) => a.datum > ausfall.datum)) l.melde("Nach dem Ausfall wurde noch Geld ausgezahlt. Das ist ein neues Darlehen und gehört in eine eigene Datei.");
    if (d.gesellschaft?.person === "nahestehende-person" && ausfall.paragraf17 > 0) l.melde("„paragraf17“ gibt es nur bei eigenen Anteilen. Eine nahestehende Person hat hier keine.");
  }
  if (zinspause && art === "gleiche-rate") l.melde("Mit „zinspause“ und gleichen Raten steht nicht fest, wie viel von einer Rate Tilgung ist. Das wird nicht unterstützt.");
}

export function leseDarlehensdatei(inhalt: string, heute: Tag): Darlehensdatei {
  const daten = leseJson(inhalt);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Datei muss ein JSON-Objekt sein.");
  if (daten["format"] !== DARLEHENSFORMAT) throw new SteuernFehler(`„format“ muss "${DARLEHENSFORMAT}" sein.`);
  const fehler: string[] = [];
  const l = new HoldingLeser(daten, "Datei", fehler);
  l.roh("format");
  const fall = l.auswahl("fall", Object.keys(DARLEHENSFAELLE) as Darlehensfall[]);
  const zinssatz = l.prozent("zinssatz", 100);
  const familie = fall === "familie";

  const g = familie ? null : l.abschnitt("gesellschaft");
  const gesellschaft = g && { person: g.auswahl("person", PERSONEN), anteil: g.prozent("anteil", 100), geschaeftsfuehrer: g.antwort("geschaeftsfuehrer"), zahlungsfaehig: g.hat("zahlungsfaehig") && g.roh("zahlungsfaehig") !== null ? g.auswahl("zahlungsfaehig", ZAHLUNGSFAEHIG) : null };
  g?.unbekannteFelder();
  if (gesellschaft?.anteil === 0) g?.melde("„anteil“ muss größer als 0 sein. Bei einer nahestehenden Person zählt der Anteil des Gesellschafters, dem sie nahesteht.");
  const f = familie ? l.abschnitt("familie") : null;
  const umstaende = f && { unabhaengig: f.antwort("unabhaengig"), fuerAnschaffung: f.antwort("fuerAnschaffung") };
  f?.unbekannteFelder();

  const datei: Darlehensdatei = {
    fall, zinssatz, gesellschaft, familie: umstaende,
    name: l.text("name"), geber: l.text("geber"), nehmer: l.text("nehmer"),
    zinsmethode: l.auswahl("zinsmethode", ZINSMETHODEN),
    letzterTagZaehlt: l.antwort("letzterTagZaehlt"),
    auszahlungen: l.liste("auszahlungen", (a) => ({ datum: a.tag("datum"), betrag: a.groesserNull("betrag") })).sort((a, b) => (a.datum < b.datum ? -1 : 1)),
    rueckzahlung: leseRueckzahlung(l.abschnitt("rueckzahlung"), zinssatz === 0),
    zahlungen: oderNull(l, "zahlungen", () => l.liste("zahlungen", (z) => ({ datum: z.tag("datum"), zinsen: z.positiv("zinsen"), tilgung: z.positiv("tilgung") })).sort((a, b) => (a.datum < b.datum ? -1 : 1)),
      "Trag alle bisherigen Zahlungen ein, [] wenn noch nichts gezahlt ist, oder null, wenn nur der Plan gerechnet werden soll."),
    schriftlichAm: oderNull(l, "schriftlichAm", () => l.tag("schriftlichAm"), "Trag den Tag der Unterschrift ein, ohne schriftlichen Vertrag null."),
    sicherheit: oderNull(l, "sicherheit", () => l.text("sicherheit"), "Beschreib die Sicherheit, z. B. Grundschuld, sonst null."),
    vergleichszins: oderNull(l, "vergleichszins", () => {
      const v = l.abschnitt("vergleichszins");
      const wert = { satz: v.prozent("satz", 100), quelle: v.text("quelle"), vom: v.tag("vom") };
      if (wert.satz === 0) v.melde("„satz“ muss größer als 0 sein. Gibt es keinen Vergleich, schreib null.");
      v.unbekannteFelder();
      return wert;
    }, "Trag den Zins ein, den ein Fremder verlangt hätte, mit Beleg, sonst null."),
    nehmerZiehtZinsenAb: l.antwort("nehmerZiehtZinsenAb"),
    ...leseKrise(l),
    beherrschung: null,
  };
  pruefeKrise(l, datei, heute);
  if ((familie && datei.nehmerZiehtZinsenAb) || (fall === "an-gesellschaft" && gesellschaft?.person === "nahestehende-person")) datei.beherrschung = l.auswahl("beherrschung", BEHERRSCHUNG);
  else if (l.hat("beherrschung") && l.roh("beherrschung") !== null) l.auswahl("beherrschung", BEHERRSCHUNG);

  if (fall === "an-gesellschaft" && zinssatz > 0 && !datei.nehmerZiehtZinsenAb) l.melde("„nehmerZiehtZinsenAb“ ist false. Bei einer GmbH oder UG sind Zinsen fast immer Betriebsausgaben. Ist das bei euch anders, wird der Fall nicht unterstützt.");

  const erste = datei.auszahlungen[0]?.datum;
  const { ersteZahlung, ende, art } = datei.rueckzahlung;
  if (!erste) l.melde("„auszahlungen“ ist leer. Trag mindestens eine ein, auch eine geplante.");
  else {
    const letzte = datei.auszahlungen.at(-1)!.datum;
    if (ersteZahlung !== null && ersteZahlung <= erste) l.melde("„ersteZahlung“ muss nach der ersten Auszahlung liegen.");
    if (ende !== null && ende <= letzte) l.melde("„ende“ muss nach der letzten Auszahlung liegen.");
    if (art !== "endfaellig" && ersteZahlung !== null && letzte >= ersteZahlung) l.melde("Mit Tilgung oder Raten muss alles vor der ersten Zahlung ausgezahlt sein. Sonst wird der Fall nicht unterstützt.");
    if (datei.zahlungen?.some((z) => z.datum < erste)) l.melde("Eine Zahlung liegt vor der ersten Auszahlung.");
  }
  if (datei.zahlungen !== null && datei.auszahlungen.some((a) => a.datum > heute)) l.melde("„zahlungen“ ist ausgefüllt, aber eine Auszahlung liegt in der Zukunft. Für einen Plan schreib bei „zahlungen“ null.");
  for (const z of datei.zahlungen ?? []) {
    if (z.datum > heute) l.melde(`Die Zahlung vom ${tagAlsText(z.datum)} liegt in der Zukunft. Trag nur ein, was geflossen ist.`);
    if (z.zinsen + z.tilgung === 0) l.melde(`Die Zahlung vom ${tagAlsText(z.datum)} hat keinen Betrag.`);
  }
  if (datei.schriftlichAm !== null && datei.schriftlichAm > heute) l.melde("„schriftlichAm“ liegt in der Zukunft. Ist der Vertrag noch nicht unterschrieben, schreib null.");

  const a = l.abschnitt("ausschluss");
  for (const [frage, text] of Object.entries(DARLEHENSVERTRAG_AUSSCHLUESSE) as [DarlehenAusschluss, string][]) if (a.antwort(frage)) fehler.push(`Nicht unterstützt: ${text} Bitte vorher mit einer Steuerberatung klären.`);
  a.unbekannteFelder();
  l.unbekannteFelder();
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  return datei;
}
