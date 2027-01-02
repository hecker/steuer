import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { type Tag, jahrVon, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { alsText, summe } from "../gemeinsam/geld.ts";
import type { Wissen } from "../gemeinsam/wissen.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import {
  ANTEILSTAUSCH_FORMAT, ANTWORTEN, type Anteilstausch, EMPFAENGER, FIRMEN, type Nachweis, ORTE, type Schritt, type Schrittart,
  TAUSCH_AUSSCHLUESSE, type TauschAusschluss, VERFAHREN, VERSCHMELZUNGEN, ZIELFORMEN, type Zeitangabe,
} from "./format.ts";
import { nachweisfristen } from "./sperrfrist.ts";

const ARTEN: readonly Schrittart[] = [
  "verkauf-gesellschaft", "verkauf-holding", "schenkung-holding", "schenkung-gesellschaft", "erbfall", "weitereinbringung", "liquidation", "gewinnausschuettung",
  "einlagenrueckgewaehr", "verschmelzung", "spaltung", "formwechsel", "insolvenz", "loeschung", "kapitalerhoehung", "kapitalerhoehung-holding", "kapitalerhoehung-aus-ruecklagen",
  "darlehensverzicht", "verpfaendung", "umzug", "anderer-schritt",
];

export function zeitangabe(l: HoldingLeser, feld: string): Zeitangabe {
  if (!l.hat(feld)) {
    l.melde(`Das Feld „${feld}“ fehlt. Noch nicht geschehen: null. Weißt du es nicht: "unklar".`);
    return null;
  }
  const wert = l.roh(feld);
  return wert === null || wert === "unklar" ? wert : l.tag(feld);
}

export const leseNachweis = (n: HoldingLeser): Nachweis => ({
  stichtag: n.tag("stichtag"), eingegangen: n.tag("eingegangen"),
  beleg: n.roh("beleg") === null ? null : n.textOderNull("beleg"),
  vomFinanzamtBeruecksichtigt: n.hat("vomFinanzamtBeruecksichtigt") ? n.auswahl("vomFinanzamtBeruecksichtigt", ANTWORTEN) : "unklar",
});

function leseSchritt(l: HoldingLeser): Schritt {
  const art = l.auswahl("art", ARTEN);
  const am = l.tag("am");
  const frage = (feld: string) => l.auswahl(feld, ANTWORTEN);
  switch (art) {
    case "verkauf-gesellschaft": return { art, am, nennbetrag: l.groesserNull("nennbetrag") };
    case "verkauf-holding": return { art, am, zumVollenWert: frage("zumVollenWert") };
    case "schenkung-holding":
    case "erbfall": return { art, am, an: l.auswahl("an", EMPFAENGER) };
    case "schenkung-gesellschaft": return { art, am, an: l.auswahl("an", ["kapitalgesellschaft", ...EMPFAENGER]), nennbetrag: l.groesserNull("nennbetrag") };
    case "weitereinbringung": return {
      art, am, in: l.auswahl("in", ZIELFORMEN), zumBuchwert: frage("zumBuchwert"), gegenNeueAnteile: frage("gegenNeueAnteile"),
      gegenleistungInGrenzen: frage("gegenleistungInGrenzen"), nennbetrag: l.groesserNull("nennbetrag"),
    };
    case "liquidation":
    case "loeschung":
    case "spaltung":
    case "darlehensverzicht":
    case "verpfaendung": return { art, am, wer: l.auswahl("wer", FIRMEN) };
    case "insolvenz": return { art, am, wer: l.auswahl("wer", FIRMEN), verfahren: l.auswahl("verfahren", VERFAHREN) };
    case "gewinnausschuettung": return { art, am, ausEinlagekonto: frage("ausEinlagekonto") };
    case "einlagenrueckgewaehr": return { art, am, betrag: l.groesserNull("betrag"), nennbetragHolding: l.groesserNull("nennbetragHolding"), buchwertVorher: l.positiv("buchwertVorher") };
    case "verschmelzung": return { art, am, wie: l.auswahl("wie", VERSCHMELZUNGEN) };
    case "formwechsel": return { art, am, wer: l.auswahl("wer", FIRMEN), in: l.auswahl("in", ZIELFORMEN) };
    case "kapitalerhoehung": return { art, am, neueZahlenVollenWert: frage("neueZahlenVollenWert"), holdingVerkauftRechteOderAnteile: frage("holdingVerkauftRechteOderAnteile") };
    case "kapitalerhoehung-holding": return { art, am, neueZahlenVollenWert: frage("neueZahlenVollenWert"), gruenderVerkauftRechteOderAnteile: frage("gruenderVerkauftRechteOderAnteile") };
    case "kapitalerhoehung-aus-ruecklagen": return { art, am };
    case "anderer-schritt": return { art, am, text: l.text("text") };
    case "umzug": return { art, am, wer: l.auswahl("wer", ["holding", "gruender"]), wohin: l.auswahl("wohin", ORTE) };
  }
}

/** Nennbetrag der eingebrachten Anteile, die die Holding an diesem Tag noch selbst hält */
export const verbleibend = (t: Anteilstausch, am: Tag): number =>
  t.einbringung.nennbetrag - summe(t.schritte.flatMap((s) => ("nennbetrag" in s && s.am < am ? [s.nennbetrag] : [])));

/** Angaben, die zusammen nicht stimmen können. Es gibt dann kein Ergebnis. */
function widersprueche(t: Anteilstausch, heute: Tag, wissen: Wissen): string[] {
  const { einbringung: e, nachweise, schritte } = t;
  const fehler: string[] = [];
  if (e.uebergang < e.vertrag) {
    fehler.push(`Der Übergang (${tagAlsText(e.uebergang)}) liegt vor dem Notarvertrag (${tagAlsText(e.vertrag)}). Rückwirkend geht ein Anteilstausch nicht, es zählt der Tag, an dem die Anteile wirklich übergehen.`);
  }
  if (jahrVon(e.vertrag) < wissen.wert("ersterVertrag")) fehler.push(`Verträge vor ${wissen.wert("ersterVertrag")} werden nicht unterstützt, damals galten andere Grenzen.`);
  if (e.nennbetrag > t.stammkapital) fehler.push(`Eingebracht sind ${alsText(e.nennbetrag)}, das Stammkapital beträgt aber nur ${alsText(t.stammkapital)}.`);
  else if (e.nennbetrag * 100 < t.stammkapital * wissen.wert("mindestbeteiligung")) {
    fehler.push(`Eingebracht sind weniger als ${wissen.wert("mindestbeteiligung")} % der GmbH. Dann können andere Regeln gelten (§ 17 und § 20 Abs. 4a EStG). Das wird nicht unterstützt.`);
  }
  for (const [name, tag] of [["antragGestellt", e.antragGestellt], ["schlussbilanzAbgegeben", e.schlussbilanzAbgegeben]] as const) {
    if (tag !== null && tag !== "unklar" && tag > heute) fehler.push(`„${name}“ liegt in der Zukunft (${tagAlsText(tag)}). Noch nicht geschehen: null eintragen.`);
  }
  if (e.schlussbilanzAbgegeben !== null && e.schlussbilanzAbgegeben !== "unklar" && e.schlussbilanzAbgegeben < e.uebergang) {
    fehler.push("Die Steuerbilanz wurde vor dem Übergang abgegeben. Gemeint ist die erste Bilanz, in der die eingebrachten Anteile stehen.");
  }
  const fristen = nachweisfristen(e.uebergang, [], heute, wissen);
  const erlaubt = fristen.map((f) => f.stichtag);
  const gesehen = new Set<Tag>();
  for (const n of nachweise) {
    if (!erlaubt.includes(n.stichtag)) fehler.push(`Nachweis zum ${tagAlsText(n.stichtag)}: Diesen Stichtag gibt es nicht. Möglich sind ${erlaubt.map(tagAlsText).join(", ")}.`);
    if (gesehen.has(n.stichtag)) fehler.push(`Nachweis zum ${tagAlsText(n.stichtag)}: Der Stichtag steht mehrfach da. Bitte nur den ersten vollständigen Nachweis eintragen.`);
    gesehen.add(n.stichtag);
    if (n.eingegangen > heute) fehler.push(`Nachweis zum ${tagAlsText(n.stichtag)}: Der Eingang (${tagAlsText(n.eingegangen)}) liegt in der Zukunft. Geplante Nachweise nicht eintragen.`);
    const frist = fristen.find((f) => f.stichtag === n.stichtag)?.frist;
    if (n.vomFinanzamtBeruecksichtigt !== "unklar" && frist && n.eingegangen <= frist) fehler.push(`Nachweis zum ${tagAlsText(n.stichtag)}: „vomFinanzamtBeruecksichtigt“ gibt es nur bei Nachweisen, die nach der Frist (${tagAlsText(frist)}) ankamen.`);
  }
  for (const s of schritte) if (s.am < e.uebergang) fehler.push(`Schritt „${s.art}“: Der ${tagAlsText(s.am)} liegt vor der Einbringung am ${tagAlsText(e.uebergang)}.`);
  const ausRuecklagen = schritte.find((s) => s.art === "kapitalerhoehung-aus-ruecklagen");
  if (ausRuecklagen && schritte.some((s) => s.am >= ausRuecklagen.am && ("nennbetrag" in s || s.art === "einlagenrueckgewaehr"))) {
    fehler.push("Nach einer Kapitalerhöhung aus Rücklagen passen die Nennbeträge nicht mehr zusammen. Spätere Schritte mit Nennbetrag oder Rückzahlung von Einlagen werden dann nicht unterstützt.");
  }
  for (const s of schritte) {
    if (s.art !== "einlagenrueckgewaehr") continue;
    const noch = verbleibend(t, s.am);
    if (noch <= 0) fehler.push(`Rückzahlung von Einlagen am ${tagAlsText(s.am)}: Nach den anderen Schritten hat die Holding dann keine eingebrachten Anteile mehr.`);
    else if (s.nennbetragHolding < noch) fehler.push(`Rückzahlung von Einlagen am ${tagAlsText(s.am)}: Der Holding gehören dann noch eingebrachte Anteile von ${alsText(noch)}. „nennbetragHolding“ zählt alle ihre Anteile an der GmbH und kann nicht kleiner sein.`);
  }
  const weg = summe(schritte.flatMap((s) => ("nennbetrag" in s ? [s.nennbetrag] : [])));
  if (weg > e.nennbetrag) fehler.push(`Die Schritte geben zusammen Anteile von ${alsText(weg)} ab, eingebracht sind aber nur ${alsText(e.nennbetrag)}.`);
  return fehler;
}

export function leseAnteilstausch(inhalt: string, heute: Tag, wissen: Wissen): Anteilstausch {
  const daten = leseJson(inhalt);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Datei muss ein JSON-Objekt sein.");
  if (daten["format"] !== ANTEILSTAUSCH_FORMAT) throw new SteuernFehler(`„format“ muss "${ANTEILSTAUSCH_FORMAT}" sein.`);
  const fehler: string[] = [];
  const l = new HoldingLeser(daten, "Datei", fehler);
  l.roh("format");
  const kopf = { gruender: l.text("gruender"), holding: l.text("holding"), gesellschaft: l.text("gesellschaft"), stammkapital: l.groesserNull("stammkapital") };

  const e = l.abschnitt("einbringung");
  const einbringung = {
    vertrag: e.tag("vertrag"),
    uebergang: e.tag("uebergang"),
    nennbetrag: e.groesserNull("nennbetrag"),
    stimmrechteDanach: e.roh("stimmrechteDanach") === "unklar" ? "unklar" as const : e.prozent("stimmrechteDanach", 100),
    neueAnteile: e.auswahl("neueAnteile", ANTWORTEN),
    anschaffungskosten: e.positiv("anschaffungskosten"),
    sonstigeGegenleistung: e.positiv("sonstigeGegenleistung"),
    antragGestellt: zeitangabe(e, "antragGestellt"),
    schlussbilanzAbgegeben: zeitangabe(e, "schlussbilanzAbgegeben"),
    gemeinerWert: null as number | null,
    kosten: e.positiv("kosten"),
  };
  if (!e.hat("gemeinerWert")) e.melde("Das Feld „gemeinerWert“ fehlt. Kennst du den Wert nicht, null eintragen. Das Programm schätzt ihn nie.");
  else if (e.roh("gemeinerWert") !== null) einbringung.gemeinerWert = e.positiv("gemeinerWert");
  e.unbekannteFelder();

  const nachweise = l.liste("nachweise", leseNachweis);
  const schritte = l.liste("schritte", leseSchritt);

  const a = l.abschnitt("ausschluss");
  const gruende: string[] = [];
  for (const frage of Object.keys(TAUSCH_AUSSCHLUESSE) as TauschAusschluss[]) if (a.antwort(frage)) gruende.push(`Nicht unterstützt: ${TAUSCH_AUSSCHLUESSE[frage]}`);
  a.unbekannteFelder();
  l.unbekannteFelder();
  if (fehler.length + gruende.length > 0) throw new SteuernFehler([...fehler, ...gruende]);

  const tausch = { ...kopf, einbringung, nachweise, schritte };
  const unstimmig = widersprueche(tausch, heute, wissen);
  if (unstimmig.length > 0) throw new SteuernFehler(unstimmig);
  return tausch;
}
