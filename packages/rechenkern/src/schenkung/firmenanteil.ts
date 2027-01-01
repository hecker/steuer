import { type Tag, jahrVon, landesfeiertage, naechsterWerktag, plusMonate, plusTage, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, anteil, prozent, summe } from "../gemeinsam/geld.ts";
import type { Wissen } from "../gemeinsam/wissen.ts";
import type { Ertragswert, Firmenanteil } from "./firmenanteil-format.ts";
import { letztesWirtschaftsjahr } from "./firmenanteil-lesen.ts";
import { nachJahren } from "./tarif.ts";

export interface Schritt { text: string; betragCent: Cent }
export interface Block { titel: string; schritte: Schritt[] }

export interface Ueberwachung {
  /** Letzter Tag der Behaltensfrist und der Lohnsummenfrist */
  ende: Tag;
  jahre: number;
  /** Wird der ganze Anteil in diesem Zeitraum verkauft, bleiben so viele Teile von `jahre` des Abschlags */
  zeitraeume: { von: Tag; bis: Tag; bleibt: number }[];
  lohnsumme: { mindestensCent: Cent; prozent: number; bisherCent: Cent | null; fehltCent: Cent | null; anzeigeBis: Tag } | null;
  /** `offenCent`: nicht begünstigter Teil. Ob Ausschüttungen bis zu dieser Höhe außer Betracht bleiben, ist nicht geklärt */
  ausschuettung: { bis: Tag; freiCent: Cent; offenCent: Cent; zuVielCent: Cent | null };
}

export interface Firmenanteilergebnis {
  gesellschaft: string;
  /** Wert des übertragenen Anteils vor der Steuerbefreiung */
  wertCent: Cent;
  beguenstigt: boolean;
  /** Warum der Anteil nicht begünstigt ist */
  grund: string | null;
  beguenstigtCent: Cent;
  steuerfreiCent: Cent;
  /** Teil des begünstigten Vermögens, der trotzdem zu versteuern ist. Auf ihn gibt es die Entlastung nach § 19a ErbStG */
  restCent: Cent;
  abzugsbetragCent: Cent;
  /** Der Schenker kam nur mit einem Pool über die Mindestbeteiligung */
  poolNoetig: boolean;
  /** Abschlag in Prozent, null ohne Begünstigung */
  abschlag: number | null;
  /** Anteil des Verwaltungsvermögens in Prozent, zwei Nachkommastellen, für 90 % und für 20 % */
  quoten: { test90: number; test20: number } | null;
  rechnung: Block[];
  hinweise: string[];
  ueberwachung: Ueberwachung | null;
}

const EURO = 100n;
/** a · b / c auf volle Euro nach oben. So runden die amtlichen Beispiele, zugunsten des Steuerpflichtigen (H E 13b.9, 13b.25). */
export const euroAuf = (a: Cent, b: number, c: number): Cent => {
  const nenner = BigInt(c) * EURO;
  return Number((BigInt(a) * BigInt(b) + nenner - 1n) / nenner) * 100;
};
const quote = (teil: Cent, ganzes: Cent): number => anteil(teil, 10_000, ganzes) / 100;
/** Vergleich ohne Rundung: teil/ganzes gegen satz % */
const mindestens = (teil: Cent, ganzes: Cent, satz: number): boolean => BigInt(teil) * 100n >= BigInt(ganzes) * BigInt(satz);
const ueber = (teil: Cent, ganzes: Cent, satz: number): boolean => BigInt(teil) * 100n > BigInt(ganzes) * BigInt(satz);

/** Wert der ganzen Gesellschaft aus eigenen Zahlen (§§ 199 bis 203, § 11 Abs. 2 Satz 3 BewG) */
function ertragswert(e: Ertragswert, wissen: Wissen): { wertCent: Cent; block: Block } {
  const satz = wissen.wert("ertragsteuerAbschlag");
  const faktor = wissen.wert("kapitalisierungsfaktor");
  const ergebnisse = e.jahre.map((j) => {
    const vorSteuern = j.gewinn + j.hinzu - j.ab;
    return { text: `Betriebsergebnis bis ${tagAlsText(j.endetAm)}, nach ${satz} % für Steuern`, betragCent: vorSteuern > 0 ? vorSteuern - prozent(vorSteuern, satz) : vorSteuern };
  });
  const gesamt = summe(ergebnisse.map((x) => x.betragCent));
  if (gesamt <= 0) throw new SteuernFehler("Die drei Jahre ergeben zusammen keinen Gewinn. Wie dann zu bewerten ist, entscheidet das Programm nicht. Nötig ist ein Gutachten.");
  const jahresertrag = anteil(gesamt, 1, e.jahre.length);
  const ertrag = anteil(gesamt, Math.round(faktor * 100), e.jahre.length * 100);
  const nachErtrag = ertrag + e.nichtNotwendig + e.beteiligungen + e.jungeEinlagen;
  const wertCent = Math.max(nachErtrag, e.substanzwert);
  return { wertCent, block: { titel: "Wert der ganzen Gesellschaft, vereinfachtes Ertragswertverfahren", schritte: [
    ...ergebnisse,
    { text: "Durchschnitt der drei Jahre", betragCent: jahresertrag },
    { text: `Durchschnitt mal ${String(faktor).replace(".", ",")}`, betragCent: ertrag },
    { text: "Vermögen, das der Betrieb nicht braucht", betragCent: e.nichtNotwendig },
    { text: "Beteiligungen", betragCent: e.beteiligungen },
    { text: "Einlagen der letzten zwei Jahre", betragCent: e.jungeEinlagen },
    { text: "Zusammen", betragCent: nachErtrag },
    { text: "Substanzwert, mindestens anzusetzen", betragCent: e.substanzwert },
    { text: "Wert der Gesellschaft", betragCent: wertCent },
  ] } };
}

/** Mindestbeteiligung, allein oder mit Poolvertrag (§ 13b Abs. 1 Nr. 3 ErbStG). null: erfüllt */
function zuKlein(f: Firmenanteil, wissen: Wissen): string | null {
  const grenze = wissen.wert("mindestbeteiligung");
  if (ueber(f.beteiligungVorher, f.stammkapital, grenze)) return null;
  const allein = `Der Schenker oder Verstorbene hielt nicht mehr als ${grenze} % am Stammkapital`;
  if (!f.pool) return `${allein}, und es gibt keinen Poolvertrag.`;
  if (!f.pool.verfuegung || !f.pool.stimmrecht) return `${allein}, und der Pool erfüllt nicht alle Bedingungen: gleiche Regeln für die Weitergabe und die Pflicht, einheitlich abzustimmen.`;
  if (!ueber(f.pool.beteiligung, f.stammkapital, grenze)) return `Auch alle Mitglieder des Pools zusammen hielten nicht mehr als ${grenze} % am Stammkapital.`;
  if (!f.pool.schriftlich) throw new SteuernFehler("Der Pool war am Tag der Übertragung nicht schriftlich vereinbart. Das Finanzamt verlangt einen schriftlichen Vertrag (R E 13b.6 Abs. 6). Der Bundesfinanzhof lässt bei einer GmbH für die gemeinsame Abstimmung auch eine mündliche Vereinbarung gelten, wenn du sie nachweisen kannst (II R 25/16). Was hier gilt, entscheidet das Programm nicht. Bitte an eine Steuerberatung wenden.");
  return null;
}

interface Werte { wert: Cent; vermoegen: Cent; jung: Cent; geld: Cent; jungesGeld: Cent; schulden: Cent }

/** Tests auf 90 % und 20 %, mit den Werten vor der Aufteilung auf den Anteil. Sonst entscheidet an der Grenze ein gerundeter Cent. */
function pruefeQuoten(w: Werte, f: Firmenanteil, wissen: Wissen) {
  const grenze90 = wissen.wert("verwaltungsvermoegenZuViel");
  const geldOhneJung = w.geld - w.jungesGeld;
  // Schulden gehen nur von altem Geld ab und nur bei einem Betrieb, ohne Sockel (BFH II R 49/21, Erlasse vom 19.06.2024, Rz. 3 bis 5)
  const brutto = w.vermoegen + w.geld;
  const fuer90 = f.hauptzweckBetrieb ? w.vermoegen + w.jungesGeld + Math.max(0, geldOhneJung - w.schulden) : brutto;
  const zuViel = mindestens(fuer90, w.wert, grenze90);
  // Der Bundesfinanzhof zieht Schulden auch vom jungen Geld ab (II R 49/21, III.3.a), die Erlasse nicht. Gerechnet ist nach den Erlassen
  const nachUrteil = w.vermoegen + Math.max(0, w.geld - w.schulden);
  const nachUrteilDarunter = zuViel && f.hauptzweckBetrieb && !mindestens(nachUrteil, w.wert, grenze90) ? quote(nachUrteil, w.wert) : null;
  const nurDurchSchulden = !zuViel && mindestens(brutto, w.wert, grenze90);
  const sockel = f.hauptzweckBetrieb ? prozent(w.wert, wissen.wert("finanzmittelSockel")) : 0;
  const fuer20 = w.vermoegen + Math.max(0, geldOhneJung - w.schulden - sockel) + w.jungesGeld;
  return { zuViel, nurDurchSchulden, nachUrteilDarunter, zuVielFuer100: ueber(fuer20, w.wert, wissen.wert("optionVerwaltungsvermoegen")), quoten: { test90: quote(fuer90, w.wert), test20: quote(fuer20, w.wert) } };
}

/** Was vom Anteil begünstigt ist, nach dem amtlichen Rechenschema (R E 13b.9 Abs. 2) */
function beguenstigtesVermoegen(w: Werte, f: Firmenanteil, wissen: Wissen): { block: Block; beguenstigt: Cent } {
  const sockelSatz = wissen.wert("finanzmittelSockel");
  const freiSatz = wissen.wert("verwaltungsvermoegenUnschaedlich");
  const geldOhneJung = w.geld - w.jungesGeld;
  const sockel = f.hauptzweckBetrieb ? prozent(w.wert, sockelSatz) : 0;
  const geldZuViel = Math.max(0, geldOhneJung - w.schulden - sockel);
  const restSchulden = w.schulden - Math.min(w.schulden, geldOhneJung);
  const saldo = w.vermoegen - w.jung + geldZuViel;
  const anteiligeSchulden = Math.min(saldo, euroAuf(restSchulden, saldo, w.wert + restSchulden));
  const netto = saldo - anteiligeSchulden;
  const basis = Math.max(0, w.wert - netto - w.jung - w.jungesGeld);
  const unschaedlich = Math.min(netto, euroAuf(basis, freiSatz, 100));
  const steuerpflichtig = Math.min(w.wert, netto - unschaedlich + w.jung + w.jungesGeld);
  const block: Block = { titel: `Verwaltungsvermögen im Anteil (§ 13b ErbStG)`, schritte: [
    { text: "Verwaltungsvermögen ohne Geld", betragCent: w.vermoegen },
    { text: "Davon jünger als zwei Jahre", betragCent: -w.jung },
    { text: "Geld und Forderungen", betragCent: w.geld },
    { text: "Davon in zwei Jahren eingelegt", betragCent: -w.jungesGeld },
    { text: "Schulden, mit dem Geld verrechnet", betragCent: -(w.schulden - restSchulden) },
    { text: f.hauptzweckBetrieb ? `Geld bis ${sockelSatz} % des Werts zählt nicht` : "Freier Sockel für Geld: keiner ohne Betrieb", betragCent: -Math.min(sockel, Math.max(0, geldOhneJung - w.schulden)) },
    { text: "Zwischensumme", betragCent: saldo },
    { text: "Anteilige übrige Schulden", betragCent: -anteiligeSchulden },
    { text: `Unschädlich, höchstens ${freiSatz} % des übrigen Werts`, betragCent: -unschaedlich },
    { text: "Junges Verwaltungsvermögen und junges Geld, immer voll", betragCent: w.jung + w.jungesGeld },
    { text: "Nicht begünstigt", betragCent: steuerpflichtig },
  ] };
  return { block, beguenstigt: w.wert - steuerpflichtig };
}

export const fristende = (t: Tag, monate: number): Tag => naechsterWerktag(plusMonate(t, monate));

function ueberwachung(f: Firmenanteil, am: Tag, heute: Tag, option: boolean, offenCent: Cent, wissen: Wissen, hinweise: string[]): Ueberwachung {
  const art = option ? "Option" : "Regel";
  const jahre = wissen.wert(`behaltensfrist${art}`);
  const ende = nachJahren(am, jahre);
  const bis = letztesWirtschaftsjahr(f.wirtschaftsjahrEnde, ende);
  const { stand } = f;
  // Beträge nach dem Ende könnten einen Verstoß verdecken oder vortäuschen.
  if (stand && stand.bis > ende) throw new SteuernFehler(`firmenanteil.stand: Löhne zählen nur bis ${tagAlsText(ende)}. Trag bei „bis“ höchstens diesen Tag ein und bei „lohnsumme“ nur die Löhne bis dahin.`);
  if (stand && stand.ausschuettungenBis > bis) throw new SteuernFehler(`firmenanteil.stand: Ausschüttungen, Gewinne und Einlagen zählen nur bis ${tagAlsText(bis)}, dem Ende des letzten Wirtschaftsjahrs in der Frist. Trag bei „ausschuettungenBis“ höchstens diesen Tag ein und nur die Beträge bis dahin.`);
  const vorbei = stand !== null && stand.bis === ende;

  let lohnsumme: Ueberwachung["lohnsumme"] = null;
  const stufe = [1, 2, 3].filter((i) => f.beschaeftigte > wissen.wert(`lohnsummeAbMehrAls${i}`)).length;
  if (stufe > 0 && f.ausgangslohnsumme > 0) {
    const satz = wissen.wert(`lohnsumme${art}${stufe}`);
    const mindestensCent = prozent(f.ausgangslohnsumme, satz);
    const anzeigeBis = fristende(ende, wissen.wert("anzeigeLohnsummeMonate"));
    const fehltCent = stand ? Math.max(0, mindestensCent - stand.lohnsumme) : null;
    lohnsumme = { mindestensCent, prozent: satz, bisherCent: stand?.lohnsumme ?? null, fehltCent, anzeigeBis };
    const feiertag = landesfeiertage(jahrVon(anzeigeBis)).get(anzeigeBis);
    if (feiertag) hinweise.push(`Der ${tagAlsText(anzeigeBis)} ist in manchen Bundesländern ein Feiertag (${feiertag}). Richte dich trotzdem nach diesem Tag.`);
    if (vorbei && fehltCent) hinweise.unshift(`Die Mindestlohnsumme ist um ${alsText(fehltCent)} verfehlt. Melde das dem Finanzamt schriftlich bis ${tagAlsText(anzeigeBis)}${anzeigeBis < heute ? ". Diese Frist ist abgelaufen, hol es sofort nach" : ""}. Der Abschlag sinkt um denselben Prozentsatz, um den der Lohn zu niedrig war (§ 13a Abs. 3 Satz 5 und Abs. 7 ErbStG).`);
  }

  const freiCent = wissen.wert("ausschuettungFrei");
  const zuVielCent = stand ? Math.max(0, stand.ausschuettungen - stand.gewinneUndEinlagen - freiCent) : null;
  if (stand && zuVielCent) {
    const offen = zuVielCent <= offenCent;
    const ungeklaert = `Ob das schadet, ist offen: Der nicht begünstigte Teil von ${alsText(offenCent)} zählt bei Entnahmen nicht mit (R E 13a.15 Abs. 1 Satz 7). Ob das auch für Ausschüttungen einer GmbH gilt, sagt keine amtliche Quelle.`;
    hinweise.unshift(stand.ausschuettungenBis < bis
      ? `Bisher liegen die Ausschüttungen ${alsText(zuVielCent)} über der Grenze. Gewinne und Einlagen bis ${tagAlsText(bis)} zählen noch dagegen. ${offen ? ungeklaert : "Bleibt es dabei, ist das ein Verstoß."} Kläre das jetzt mit einer Steuerberatung.`
      : `Die Ausschüttungen liegen ${alsText(zuVielCent)} über der Grenze. ${offen ? `${ungeklaert} Kläre das sofort mit einer Steuerberatung: Ist es ein Verstoß, läuft für die Anzeige nur ein Monat` : "Das ist ein Verstoß gegen die Behaltensfrist und gehört binnen eines Monats schriftlich angezeigt"} (§ 13a Abs. 6 Satz 1 Nr. 3 und Abs. 7 ErbStG).`);
  }
  return {
    ende, jahre, lohnsumme, ausschuettung: { bis, freiCent, offenCent, zuVielCent },
    zeitraeume: Array.from({ length: jahre }, (_, i) => ({ von: plusTage(nachJahren(am, i), 1), bis: nachJahren(am, i + 1), bleibt: i })),
  };
}

/** Abzugsbetrag auf das, was der Abschlag übrig lässt, mit Gleitzone (§ 13a Abs. 2 ErbStG) */
export function abzugsbetrag(danach: Cent, wissen: Wissen): Cent {
  const hoechstens = wissen.wert("abzugsbetrag");
  const kuerzung = Math.floor((Math.max(0, danach - hoechstens) * wissen.wert("abzugsbetragKuerzung")) / 10_000) * 100;
  return Math.min(danach, Math.max(0, hoechstens - kuerzung));
}

/** Steuerbefreiung für einen Anteil an einer GmbH oder UG (§§ 13a, 13b ErbStG) */
export function berechneFirmenanteil(f: Firmenanteil, am: Tag, heute: Tag, wissen: Wissen): Firmenanteilergebnis {
  const rechnung: Block[] = [];
  const hinweise: string[] = [];
  let gesamt: Cent;
  if (typeof f.wert === "number") gesamt = f.wert;
  else {
    const e = ertragswert(f.wert, wissen);
    gesamt = e.wertCent;
    rechnung.push(e.block);
    hinweise.push("Der Ertragswert ist eine Vorbereitung. Den Wert stellt das Finanzamt der Gesellschaft fest. Der Faktor 13,75 passt nicht zu jeder Firma.");
  }
  const teil = (cent: Cent): Cent => (f.werteFuer === "anteil" ? cent : anteil(cent, f.uebertragen, f.stammkapital));
  const wertCent = teil(gesamt);
  if (f.werteFuer === "gesellschaft") rechnung.push({ titel: "Wert des Anteils", schritte: [
    { text: "Wert der Gesellschaft", betragCent: gesamt },
    { text: `Davon ${alsText(f.uebertragen)} von ${alsText(f.stammkapital)} Stammkapital`, betragCent: wertCent },
  ] });

  const nichts = (grund: string, quoten: Firmenanteilergebnis["quoten"]): Firmenanteilergebnis => ({
    gesellschaft: f.gesellschaft, wertCent, beguenstigt: false, grund, beguenstigtCent: 0, steuerfreiCent: 0, restCent: 0, abzugsbetragCent: 0, poolNoetig: false, abschlag: null, quoten, rechnung, hinweise, ueberwachung: null,
  });
  const klein = zuKlein(f, wissen);
  if (klein) return nichts(klein, null);

  const ganz: Werte = {
    wert: gesamt, vermoegen: summe(f.verwaltungsvermoegen.map((v) => v.betrag)), jung: summe(f.verwaltungsvermoegen.filter((v) => v.jung).map((v) => v.betrag)),
    geld: f.finanzmittel, jungesGeld: Math.min(f.finanzmittel, f.jungeFinanzmittel), schulden: f.schulden,
  };
  const q = pruefeQuoten(ganz, f, wissen);
  if (q.nachUrteilDarunter !== null) hinweise.push(`Hier kommt es auf das junge Geld an. Gerechnet ist wie beim Finanzamt: Schulden gehen davon nicht ab (Erlasse vom 19.06.2024). Der Bundesfinanzhof hat sie auch davon abgezogen (II R 49/21). Dann wären es nur ${String(q.nachUrteilDarunter).replace(".", ",")} % Verwaltungsvermögen, und ein Teil des Anteils könnte steuerfrei sein. Sprich mit einer Steuerberatung.`);
  if (q.zuViel) return nichts(`Der Anteil besteht zu mindestens ${wissen.wert("verwaltungsvermoegenZuViel")} % aus Verwaltungsvermögen (§ 13b Abs. 2 Satz 2 ErbStG).`, q.quoten);
  if (q.nurDurchSchulden) hinweise.push(`Nur weil die Schulden vom Geld abgehen, liegt das Verwaltungsvermögen unter ${wissen.wert("verwaltungsvermoegenZuViel")} %. So rechnen der Bundesfinanzhof (II R 49/21) und die Finanzämter. Das Finanzamt kann prüfen, ob die Gestaltung missbräuchlich ist (§ 42 AO).`);
  const b = beguenstigtesVermoegen({ wert: wertCent, vermoegen: teil(ganz.vermoegen), jung: teil(ganz.jung), geld: teil(ganz.geld), jungesGeld: teil(ganz.jungesGeld), schulden: teil(ganz.schulden) }, f, wissen);
  if (b.beguenstigt > wissen.wert("beguenstigtHoechstens")) throw new SteuernFehler(`Das begünstigte Vermögen liegt über ${alsText(wissen.wert("beguenstigtHoechstens"))}. Dafür gelten eigene Regeln (§§ 13c, 28a ErbStG). Das wird nicht unterstützt.`);
  rechnung.push(b.block);

  const option = f.verschonung === "100" && !q.zuVielFuer100;
  if (f.verschonung === "100" && !option) hinweise.push(`100 % gibt es nicht: Mehr als ${wissen.wert("optionVerwaltungsvermoegen")} % des Anteils sind Verwaltungsvermögen. Gerechnet ist mit ${wissen.wert("abschlagRegel")} % (§ 13a Abs. 10 Satz 2 ErbStG, R E 13a.21 Abs. 4).`);
  if (option) hinweise.push("100 % gibt es nur auf schriftlichen Antrag beim Finanzamt, und er lässt sich nicht zurücknehmen. Er geht, bis der Steuerbescheid endgültig ist (R E 13a.21 Abs. 2).");
  const abschlag = wissen.wert(option ? "abschlagOption" : "abschlagRegel");
  const verschont = Math.min(b.beguenstigt, euroAuf(b.beguenstigt, abschlag, 100));
  const danach = b.beguenstigt - verschont;
  const abzug = option ? 0 : abzugsbetrag(danach, wissen);
  const restCent = danach - abzug;
  rechnung.push({ titel: "Steuerbefreiung (§ 13a ErbStG)", schritte: [
    { text: "Wert des Anteils", betragCent: wertCent },
    { text: "Davon begünstigt", betragCent: b.beguenstigt },
    { text: `Abschlag ${abschlag} %`, betragCent: -verschont },
    ...(option ? [] : [{ text: "Abzugsbetrag", betragCent: -abzug }]),
    { text: "Vom begünstigten Teil zu versteuern", betragCent: restCent },
    { text: "Nicht begünstigter Teil", betragCent: wertCent - b.beguenstigt },
  ] });

  if (f.schuldenGekuerzt) hinweise.push("Die Schulden zählen nur bis zum Durchschnitt der letzten drei Jahre, weil der Anstieg nicht aus dem Betrieb kam (§ 13b Abs. 8 Satz 2 ErbStG).");
  if (f.schulden > 0) hinweise.push("Schulden, die wirtschaftlich nicht belasten, dürfen nicht unter „schulden“ stehen, z. B. bei einem Rangrücktritt (R E 13b.28 Abs. 2).");
  if (f.pool) hinweise.push("Der Poolvertrag muss bis zum Ende der Behaltensfrist gelten, auch für den Empfänger. Wird er aufgehoben oder sinkt der Pool auf 25 % oder weniger, fällt die Befreiung anteilig weg (R E 13a.17).");
  if (!option) hinweise.push("Den Abzugsbetrag gibt es für Firmenvermögen von derselben Person nur einmal in zehn Jahren (§ 13a Abs. 2 Satz 3 ErbStG).");
  const u = ueberwachung(f, am, heute, option, wertCent - b.beguenstigt, wissen, hinweise);
  hinweise.push(`Ein Verstoß gegen die Behaltensfrist gehört innerhalb von ${wissen.wert("anzeigeVerstossMonate")} Monat schriftlich angezeigt, auch wenn keine Steuer entsteht (§ 13a Abs. 7 ErbStG). Dazu zählen Verkauf, Auflösung, Rückzahlung von Stammkapital und der Verkauf wichtiger Teile des Betriebs.`);
  return {
    gesellschaft: f.gesellschaft, wertCent, beguenstigt: true, grund: null,
    beguenstigtCent: b.beguenstigt, steuerfreiCent: verschont + abzug, restCent, abzugsbetragCent: abzug, poolNoetig: !ueber(f.beteiligungVorher, f.stammkapital, wissen.wert("mindestbeteiligung")), abschlag, quoten: q.quoten, rechnung, hinweise, ueberwachung: u,
  };
}
