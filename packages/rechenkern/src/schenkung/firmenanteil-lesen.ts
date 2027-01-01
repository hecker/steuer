import { type Tag, jahrVon, plusMonate, plusTage, tagAlsText } from "../gemeinsam/datum.ts";
import { type Cent, summe } from "../gemeinsam/geld.ts";
import type { HoldingLeser } from "../holding/lesen.ts";
import {
  type Betriebsergebnis, type Ertragswert, FIRMENANTEIL_AUSSCHLUESSE, type Firmenanteil, type FirmenanteilAusschluss, type Pool, TOECHTER, VERWALTUNGSVERMOEGEN, type Verstoss, type Verwaltungsvermoegensart, type Zwischenstand,
} from "./firmenanteil-format.ts";

const MONATE_IM_JAHR = 12;
const JAHRE_ERTRAGSWERT = 3;

/** Ganze Monatsenden bleiben Monatsenden, z. B. 28.02. nach 29.02. */
const jahrFrueher = (t: Tag): Tag => plusTage(plusMonate(plusTage(t, 1), -MONATE_IM_JAHR), -1);

const posten = (l: HoldingLeser) => ({ was: l.text("was"), betrag: l.groesserNull("betrag") });

function leseJahr(l: HoldingLeser): Betriebsergebnis {
  const jahr = { endetAm: l.tag("endetAm"), gewinn: l.betrag("gewinn") };
  const zusammen = (feld: string): Cent => summe(l.liste(feld, posten).map((p) => p.betrag));
  return { ...jahr, hinzu: zusammen("hinzu"), ab: zusammen("ab") };
}

function leseErtragswert(l: HoldingLeser, am: Tag): Ertragswert {
  const jahre = l.liste("jahre", leseJahr).sort((a, b) => (a.endetAm < b.endetAm ? -1 : 1));
  const letztes = jahre.at(-1);
  if (jahre.length !== JAHRE_ERTRAGSWERT) l.melde("„jahre“ braucht genau die letzten drei Wirtschaftsjahre, die vor „am“ zu Ende waren. Gibt es die Firma noch nicht so lange, wird das nicht unterstützt.");
  else if (letztes) {
    if (letztes.endetAm >= am || plusMonate(letztes.endetAm, MONATE_IM_JAHR) < am) l.melde(`Das letzte Wirtschaftsjahr unter „jahre“ muss das letzte sein, das vor dem ${tagAlsText(am)} zu Ende war.`);
    for (const [i, j] of jahre.entries()) {
      const danach = jahre[i + 1];
      if (danach && j.endetAm !== jahrFrueher(danach.endetAm)) l.melde("Die drei Wirtschaftsjahre unter „jahre“ müssen volle zwölf Monate haben und direkt aufeinander folgen. Kürzere Jahre werden nicht unterstützt.");
    }
  }
  if (l.antwort("verkaufImLetztenJahr")) l.melde("Gab es im letzten Jahr einen Verkauf von Anteilen unter Fremden, gilt dieser Preis, nicht der Ertragswert (§ 11 Abs. 2 Satz 2 BewG). Lass den Wert daraus ableiten und trag ihn als „wert“ ein.");
  if (l.antwort("verfahrenPasstNicht")) l.melde("Dann ist das vereinfachte Ertragswertverfahren nicht geeignet (§ 199 Abs. 1 BewG, R B 199.1 Abs. 6). Nötig ist ein Gutachten.");
  const e = { jahre, nichtNotwendig: l.positiv("nichtNotwendig"), beteiligungen: l.positiv("beteiligungen"), jungeEinlagen: l.positiv("jungeEinlagen"), substanzwert: l.positiv("substanzwert") };
  l.unbekannteFelder();
  return e;
}

function lesePool(l: HoldingLeser): Pool {
  const pool = { beteiligung: l.groesserNull("beteiligung"), verfuegung: l.antwort("verfuegung"), stimmrecht: l.antwort("stimmrecht"), schriftlich: l.antwort("schriftlichAmStichtag") };
  l.unbekannteFelder();
  return pool;
}

function leseStand(l: HoldingLeser, am: Tag, heute: Tag): Zwischenstand {
  const stand = { bis: l.tag("bis"), lohnsumme: l.positiv("lohnsumme"), ausschuettungenBis: l.tag("ausschuettungenBis"), ausschuettungen: l.positiv("ausschuettungen"), gewinneUndEinlagen: l.positiv("gewinneUndEinlagen") };
  for (const feld of ["bis", "ausschuettungenBis"] as const) {
    if (stand[feld] <= am) l.melde(`„${feld}“ muss nach „am“ liegen.`);
    if (stand[feld] > heute) l.melde(`„${feld}“ liegt in der Zukunft: ${tagAlsText(stand[feld])}.`);
  }
  l.unbekannteFelder();
  return stand;
}

function leseVerstoss(l: HoldingLeser, am: Tag, heute: Tag, uebertragen: Cent): Verstoss {
  const pruefeTag = (t: Tag, feld: string): void => {
    if (t <= am) l.melde(`„${feld}“ muss nach der Übertragung liegen.`);
    if (t > heute) l.melde(`„${feld}“ liegt in der Zukunft: ${tagAlsText(t)}. Nur was schon geschehen ist, gehört hierher.`);
  };
  const verkaeufe = l.liste("verkaeufe", (v) => {
    const verkauf = { am: v.tag("am"), nennbetrag: v.groesserNull("nennbetrag") };
    if (v.antwort("erloesNeuAngelegt")) v.melde("Der Erlös ist ganz oder zum Teil neu angelegt. Ob die Nachsteuer dann entfällt (§ 13a Abs. 6 Satz 3 und 4 ErbStG), entscheidet das Programm nicht. Bitte an eine Steuerberatung wenden. Den Verkauf musst du trotzdem binnen eines Monats anzeigen.");
    return verkauf;
  }).sort((a, b) => (a.am < b.am ? -1 : 1));
  for (const v of verkaeufe) pruefeTag(v.am, "am");
  const aufgeloestAm = l.tagOderNull("aufgeloestAm");
  if (aufgeloestAm) pruefeTag(aufgeloestAm, "aufgeloestAm");
  const letzter = verkaeufe.at(-1);
  if (aufgeloestAm && letzter && letzter.am > aufgeloestAm) l.melde("Ein Verkauf nach der Auflösung wird nicht unterstützt.");
  const vorherGehalten = verkaeufe.length > 0 || l.hat("vorherGehalten") ? l.positiv("vorherGehalten") : 0;
  if (summe(verkaeufe.map((v) => v.nennbetrag)) > vorherGehalten + uebertragen) l.melde("Verkauft ist mehr, als der Empfänger mit „vorherGehalten“ und „uebertragen“ hatte.");
  if (verkaeufe.length === 0 && !aufgeloestAm) l.melde("„verstoss“ braucht einen Verkauf oder „aufgeloestAm“. Ohne beides lass den Abschnitt weg.");
  l.unbekannteFelder();
  return { verkaeufe, vorherGehalten, aufgeloestAm };
}

export function leseFirmenanteil(l: HoldingLeser, am: Tag, heute: Tag, hoechstensOhneLohnsumme: number): Firmenanteil {
  const gesellschaft = l.text("gesellschaft");
  const stammkapital = l.groesserNull("stammkapital");
  const beteiligungVorher = l.groesserNull("beteiligungVorher");
  const uebertragen = l.groesserNull("uebertragen");
  if (beteiligungVorher > stammkapital) l.melde("„beteiligungVorher“ ist höher als „stammkapital“.");
  if (uebertragen > beteiligungVorher) l.melde("„uebertragen“ ist höher als „beteiligungVorher“.");
  const pool = l.hat("pool") && l.roh("pool") !== null ? lesePool(l.abschnitt("pool")) : null;
  if (pool && (pool.beteiligung < beteiligungVorher || pool.beteiligung > stammkapital)) l.melde("„beteiligung“ im Pool zählt die Anteile aller Mitglieder mit, auch die des Schenkers oder Verstorbenen, und ist höchstens das Stammkapital.");

  const werteFuer = l.auswahl("werteFuer", ["gesellschaft", "anteil"]);
  if (l.hat("wert") === l.hat("ertragswert")) l.melde("Trag entweder „wert“ ein (Bescheid, Gutachten oder Verkaufspreis) oder „ertragswert“ mit eigenen Zahlen.");
  if (l.hat("ertragswert") && werteFuer === "anteil") l.melde("„ertragswert“ rechnet immer mit der ganzen Gesellschaft. Dann muss „werteFuer“ \"gesellschaft\" sein.");
  const wert = l.hat("ertragswert") ? leseErtragswert(l.abschnitt("ertragswert"), am) : l.hat("wert") ? l.groesserNull("wert") : 0;

  const verwaltungsvermoegen = l.liste("verwaltungsvermoegen", (p) => ({
    art: p.auswahl("art", Object.keys(VERWALTUNGSVERMOEGEN) as Verwaltungsvermoegensart[]), ...posten(p), jung: p.antwort("unterZweiJahre"),
  }));
  if (l.auswahl("toechter", TOECHTER) === "fehlt") l.melde("Bei Beteiligungen an Personengesellschaften und an Kapitalgesellschaften über 25 % zählen deren Verwaltungsvermögen, Geld und Schulden anteilig mit (§ 13b Abs. 9 ErbStG). Ohne diese Zahlen rechnet das Programm nicht.");

  const vorhanden = l.positiv("schulden");
  const durchschnitt = l.positiv("schuldenDurchschnittDreiJahre");
  const zuViel = vorhanden > durchschnitt && !l.antwort("schuldenanstiegAusBetrieb");
  const beschaeftigte = l.ganzeZahl("beschaeftigte", 0, 100_000);
  const mitLohnsumme = beschaeftigte > hoechstensOhneLohnsumme;
  const ende = l.text("wirtschaftsjahrEnde");
  const gueltig = /^(0[1-9]|1[0-2])-\d{2}$/.test(ende) && plusTage(`2027-${ende.slice(0, 2)}-01`, Number(ende.slice(3)) - 1).slice(5) === ende;
  if (!gueltig) l.melde("„wirtschaftsjahrEnde“ muss Monat und Tag sein, z. B. \"12-31\". Für Ende Februar \"02-28\".");

  const anteil: Firmenanteil = {
    gesellschaft, stammkapital, beteiligungVorher, uebertragen, pool,
    verschonung: l.auswahl("verschonung", ["85", "100"]),
    hauptzweckBetrieb: l.antwort("hauptzweckBetrieb"),
    werteFuer, wert, verwaltungsvermoegen,
    finanzmittel: l.positiv("finanzmittel"),
    jungeFinanzmittel: l.positiv("jungeFinanzmittel"),
    schulden: zuViel ? durchschnitt : vorhanden, schuldenGekuerzt: zuViel,
    beschaeftigte, ausgangslohnsumme: mitLohnsumme || l.hat("ausgangslohnsumme") ? l.positiv("ausgangslohnsumme") : 0,
    wirtschaftsjahrEnde: gueltig ? ende : "12-31",
    stand: l.hat("stand") && l.roh("stand") !== null ? leseStand(l.abschnitt("stand"), am, heute) : null,
    verstoss: l.hat("verstoss") && l.roh("verstoss") !== null ? leseVerstoss(l.abschnitt("verstoss"), am, heute, uebertragen) : null,
  };
  const a = l.abschnitt("ausschluss");
  for (const [frage, text] of Object.entries(FIRMENANTEIL_AUSSCHLUESSE) as [FirmenanteilAusschluss, string][]) if (a.antwort(frage)) l.fehler.push(`Nicht unterstützt: ${text}`);
  a.unbekannteFelder();
  l.unbekannteFelder();
  return anteil;
}

/** Letztes Wirtschaftsjahr, das spätestens an `bis` endet */
export function letztesWirtschaftsjahr(ende: string, bis: Tag): Tag {
  const inJahr = (jahr: number): Tag => (ende === "02-28" ? plusTage(`${jahr}-03-01`, -1) : `${jahr}-${ende}`);
  const t = inJahr(jahrVon(bis));
  return t <= bis ? t : inJahr(jahrVon(bis) - 1);
}
