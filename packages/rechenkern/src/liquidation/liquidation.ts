import type { Quelle } from "../gemeinsam/wissen.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { type Tag, jahrVon, plusTage, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, summe } from "../gemeinsam/geld.ts";
import { type Sperrjahr, type Termin, type Weg, sperrjahr, stichtage, termine, wege } from "./ablauf.ts";
import { LIQUIDATION_NICHT_UNTERSTUETZT, type Liquidation } from "./format.ts";
import { type Auskehrung, type Steuerfolge, steuerfolgen, teileAuskehrung } from "./gesellschafter.ts";
import { leseLiquidation } from "./lesen.ts";
import { type Abwicklungssteuern, abwicklungssteuern, rechtsjahr } from "./steuern.ts";
import { type Bilanzposten, type Stand, keinGeldFuerSteuern, pruefeSchluss, pruefeVerlauf, standAm } from "./verlauf.ts";

export interface Liquidationsbilanz {
  art: "eroeffnung" | "abschluss" | "schluss";
  stichtag: Tag;
  aktiva: Bilanzposten[];
  passiva: Bilanzposten[];
  bilanzsummeCent: Cent;
  /** Seit der vorigen Bilanz, null bei der Eröffnung */
  ergebnis: { vorSteuernCent: Cent; steuernCent: Cent; nachSteuernCent: Cent } | null;
}

export interface Abwicklungsgewinn {
  /** Vermögen vor der Verteilung und vor den Steuern auf diesen Gewinn */
  endvermoegenCent: Cent;
  anfangsvermoegenCent: Cent;
  /** Steuerfreie Erträge (ab) und Kosten, die den Gewinn nicht mindern (dazu) */
  steuerfreieErtraegeCent: Cent;
  nichtAbziehbarCent: Cent;
  gewinnCent: Cent;
}

export interface Liquidationsergebnis {
  firma: string;
  aufloesung: Tag;
  verteilung: Tag;
  geplant: boolean;
  sperrjahr: Sperrjahr;
  termine: Termin[];
  bilanzen: Liquidationsbilanz[];
  gewinn: Abwicklungsgewinn;
  steuern: Abwicklungssteuern & { vorauszahlungenCent: Cent; nochZuZahlenCent: Cent };
  auskehrung: Auskehrung;
  gesellschafter: Steuerfolge[];
  wege: Weg[];
  hinweise: string[];
  offen: string[];
  quellen: Quelle[];
  nichtUnterstuetzt: readonly string[];
}

/** Steuerlicher Gewinn seit dem letzten Abschluss vor der Auflösung. Eine Abwertung in der Eröffnungsbilanz zählt dazu (§ 11 Abs. 4 KStG). */
const abwertung = (d: Liquidation): Cent => summe(d.vermoegen.map((v) => v.buchwert - v.eroeffnung));
const steuergewinn = (d: Liquidation, s: Stand): Cent => s.ergebnis - s.ohneSteuerwirkung - abwertung(d);

function bilanz(d: Liquidation, art: Liquidationsbilanz["art"], stichtag: Tag, s: Stand, steuern: Cent, davor: { ergebnis: Cent; steuern: Cent } | null): Liquidationsbilanz {
  const nochSteuer = steuern - s.vorauszahlungen;
  const posten = (text: string, betragCent: Cent): Bilanzposten[] => (betragCent > 0 ? [{ text, betragCent }] : []);
  const aktiva = [...s.aktiva, ...posten("Umsatzsteuer, Erstattung", -s.umsatzsteuer), ...posten("Steuern auf den Gewinn, Erstattung", -nochSteuer), ...posten("Bankguthaben", s.bank)];
  const anfang = summe(d.vermoegen.map((v) => v.buchwert)) - summe(d.schulden.map((x) => x.betrag));
  const nachSteuern = s.ergebnis - steuern;
  const passiva: Bilanzposten[] = [
    { text: "Stammkapital", betragCent: d.stammkapital },
    { text: "Übriges Eigenkapital aus dem letzten Abschluss", betragCent: anfang - d.stammkapital },
    { text: "Abwertung in der Eröffnungsbilanz", betragCent: -abwertung(d) },
    { text: "Ergebnis seit der Auflösung", betragCent: nachSteuern },
    ...posten("Steuern auf den Gewinn", nochSteuer), ...posten("Umsatzsteuer", s.umsatzsteuer), ...s.schulden,
  ].filter((p) => p.betragCent !== 0);
  const bilanzsummeCent = summe(aktiva.map((p) => p.betragCent));
  if (bilanzsummeCent !== summe(passiva.map((p) => p.betragCent))) throw new SteuernFehler(`Interner Fehler: Die Bilanz zum ${tagAlsText(stichtag)} geht nicht auf.`);
  const vorSteuernCent = davor ? s.ergebnis - davor.ergebnis : 0;
  const steuernCent = davor ? steuern - davor.steuern : 0;
  return { art, stichtag, aktiva, passiva, bilanzsummeCent, ergebnis: davor ? { vorSteuernCent, steuernCent, nachSteuernCent: vorSteuernCent - steuernCent } : null };
}

function hinweise(d: Liquidation, e: { gewinn: Cent; folgen: Steuerfolge[]; auskehrung: Auskehrung; sperrjahr: Sperrjahr; heute: Tag; satz: number; satzAmAnfang: number }): string[] {
  const { gewinn, folgen, auskehrung, heute, satz, satzAmAnfang } = e;
  const endjahr = jahrVon(d.verteilung);
  const recht = rechtsjahr(endjahr);
  const menschen = folgen.filter((f) => f.art === "mensch");
  const firmen = folgen.filter((f) => f.art === "gmbh");
  const einbehalten = summe(folgen.map((f) => f.kapitalertragsteuerCent ?? 0));
  const vortrag = Math.max(d.verlustvortragKoerperschaftsteuer, d.verlustvortragGewerbesteuer);
  return [
    ...folgen.flatMap((f) => (f.sperrfrist ? [f.sperrfrist.text] : [])),
    ...(d.verteilung > heute ? ["Das ist ein Plan. Ändern sich Beträge, Tage oder Gesetze, rechne neu. Die echten Zahlen stehen erst am Tag der Verteilung fest."] : []),
    ...(endjahr > recht ? [`Für Jahre nach ${recht} rechnet das Programm mit den heute bekannten Gesetzen. Der Körperschaftsteuersatz dieser Jahre steht schon fest, Hebesätze können sich ändern.`] : []),
    ...(gewinn > 0 && jahrVon(d.aufloesung) < endjahr && satz !== satzAmAnfang ? [`Auf den ganzen Gewinn kommt der Körperschaftsteuersatz des Jahres, in dem die Liquidation endet: ${satz} % statt ${satzAmAnfang} %. Das folgt aus einem Urteil zum Recht am Ende des Zeitraums (BFH vom 23.01.2013, I R 35/12, Rn. 14). Eine amtliche Aussage genau zum sinkenden Satz ab 2028 haben wir nicht gefunden.`] : []),
    ...(d.aufloesung > d.beschluss ? [`Die Liquidation beginnt erst nach dem Beschluss. Das gilt nur, wenn der ${tagAlsText(d.aufloesung)} als Tag der Auflösung im Beschluss steht. Sonst wirkt er sofort (H 11 KStH).`] : []),
    ...(d.verteilung < e.sperrjahr.sicherAb ? [`Das Sperrjahr endet an einem freien Tag (${e.sperrjahr.keinWerktag}). Ob es sich dadurch verlängert, sagt das Gesetz nicht klar. Sicher ist die Verteilung ab ${tagAlsText(e.sperrjahr.sicherAb)}.`] : []),
    "Verteile erst, wenn alle Steuern bezahlt sind oder das Geld dafür sicher zurückliegt. Wer als Liquidator zu früh verteilt, haftet selbst (§ 73 Abs. 3 GmbHG).",
    "Die Steuern in den Abschlüssen vor dem Ende sind geschätzt: bisheriger Gewinn, mit dem Körperschaftsteuersatz des Jahres, in dem die Liquidation enden soll.",
    "Frag das Finanzamt früh, welche Zeiträume es veranlagt und bis wann es die Erklärungen erwartet. Teilt es die Liquidation auf, weichen die Steuern ab.",
    ...(gewinn < 0 ? [`Die Liquidation macht steuerlich ${alsText(-gewinn)} Verlust. Er geht mit der GmbH unter. Ob ein Rücktrag in frühere Jahre möglich ist, prüft das Programm nicht.`] : []),
    ...(gewinn >= 0 && vortrag > gewinn ? ["Vom Verlustvortrag bleibt etwas übrig. Dieser Rest geht mit der GmbH unter."] : []),
    ...(d.einlagekonto > 0 ? ["Das Einlagekonto zählt nur mit dem festgestellten Betrag. Die GmbH muss die Rückzahlung daraus rechtzeitig bescheinigen. Ohne Bescheinigung gilt der Betrag als Kapitalertrag (§ 27 Abs. 5 KStG). Anschaffungskosten und Buchwert müssen die Einlagen enthalten."] : []),
    ...(auskehrung.kapitalertragCent > 0 ? ["Die GmbH stellt jedem Gesellschafter eine Steuerbescheinigung über die Kapitalertragsteuer aus."] : []),
    ...(einbehalten % 100 !== 0 ? [`An das Finanzamt geht die Kapitalertragsteuer aller Gesellschafter zusammen, auf volle Euro abgerundet: ${alsText(Math.trunc(einbehalten / 100) * 100)} (§ 44 Abs. 1 Satz 6 EStG).`] : []),
    ...(menschen.some((f) => f.kapitalertragsteuerCent === null) ? ["Mit Kirchensteuer ändert sich auch der Satz der Kapitalertragsteuer. Diese Beträge rechnet das Programm nicht."] : []),
    ...(menschen.some((f) => f.kapitalertragCent > 0) ? ["Für den Kapitalertrag ist die Steuer privat mit dem Abzug normalerweise erledigt. Ab 25 % Anteil, oder ab 1 % mit maßgeblicher Arbeit für die GmbH, gibt es auf Antrag das Teileinkünfteverfahren (§ 32d Abs. 2 Nr. 3 EStG)."] : []),
    ...(menschen.some((f) => f.gewinnCent !== 0) ? [`Gewinn oder Verlust aus der Rückzahlung des Kapitals zählt normalerweise im Jahr, in dem die Liquidation endet, hier ${endjahr}. Steht ein Verlust vorher sicher fest, kann er früher zählen (H 17 EStH, „Auflösung und Kapitalherabsetzung“).`] : []),
    ...(menschen.some((f) => f.persoenlichZuVersteuernCent === null) ? ["Ob ein Verlust zählt, hängt davon ab, wie und wann die Anteile erworben wurden (§ 17 Abs. 2 Satz 6 EStG). Nach deinen Angaben ist das nicht klar. Das Programm rechnet ihn nicht."] : []),
    ...(firmen.length > 0 ? ["Bei einer GmbH als Gesellschafterin ist die Steuer so gerechnet, als hätte sie im selben Jahr weder anderen Gewinn noch Verlust und das Kalenderjahr als Geschäftsjahr. Die einbehaltene Kapitalertragsteuer wird ihr angerechnet."] : []),
    ...(firmen.some((f) => f.gewinnCent < 0) ? ["Den Verlust aus der Beteiligung darf eine GmbH steuerlich nicht abziehen (§ 8b Abs. 3 Satz 3 KStG)."] : []),
  ];
}

export function berechneLiquidation(inhalt: string, heute: Tag): Liquidationsergebnis {
  const d = leseLiquidation(inhalt);
  const wissen = ladeWissen("liquidation", jahrVon(d.aufloesung));
  pruefeVerlauf(d);
  const schluss = standAm(d, d.verteilung);
  pruefeSchluss(d, schluss);
  const endjahr = jahrVon(d.verteilung);
  const steuernBis = (s: Stand, am: Tag): Abwicklungssteuern => abwicklungssteuern(d, steuergewinn(d, s), am, endjahr, wissen);

  const eroeffnung = standAm({ ...d, vorgaenge: [] }, plusTage(d.aufloesung, -1));
  const bilanzen = [bilanz(d, "eroeffnung", d.aufloesung, eroeffnung, 0, null)];
  let davor = { ergebnis: 0, steuern: 0 };
  for (const stichtag of [...stichtage(d), d.verteilung]) {
    const s = stichtag === d.verteilung ? schluss : standAm(d, stichtag);
    const steuern = steuernBis(s, stichtag).summeCent;
    bilanzen.push(bilanz(d, stichtag === d.verteilung ? "schluss" : "abschluss", stichtag, s, steuern, davor));
    davor = { ergebnis: s.ergebnis, steuern };
  }

  const gewinnCent = steuergewinn(d, schluss);
  const steuern = steuernBis(schluss, d.verteilung);
  const nochZuZahlenCent = steuern.summeCent - schluss.vorauszahlungen;
  if (nochZuZahlenCent < 0) throw new SteuernFehler(`Die Vorauszahlungen sind um ${alsText(-nochZuZahlenCent)} höher als die Steuer. Dann ist vor der Verteilung noch eine Erstattung offen. Das wird nicht unterstützt. Trag nur ein, was nach einer Herabsetzung bezahlt bleibt.`);
  if (nochZuZahlenCent > schluss.bank) throw keinGeldFuerSteuern(nochZuZahlenCent - schluss.bank);
  const auskehrung = teileAuskehrung(schluss.bank - nochZuZahlenCent, d.stammkapital, d.einlagekonto, d.sonderausweis);
  const folgen = steuerfolgen(d, auskehrung, wissen);
  const frei = summe(d.vorgaenge.map((v) => (v.art === "ertrag" && !v.zaehltFuerSteuer ? v.netto : v.art === "aufloesung-rueckstellung" && !v.zaehltFuerSteuer ? v.betrag : 0)));
  const sperre = sperrjahr(d.glaeubigeraufruf, wissen);
  return {
    firma: d.firma, aufloesung: d.aufloesung, verteilung: d.verteilung, geplant: d.verteilung > heute,
    sperrjahr: sperre, termine: termine(d, sperre, wissen), bilanzen,
    gewinn: {
      endvermoegenCent: schluss.bank + schluss.vorauszahlungen,
      anfangsvermoegenCent: summe(d.vermoegen.map((v) => v.buchwert)) - summe(d.schulden.map((x) => x.betrag)),
      steuerfreieErtraegeCent: frei, nichtAbziehbarCent: frei - schluss.ohneSteuerwirkung, gewinnCent,
    },
    steuern: { ...steuern, vorauszahlungenCent: schluss.vorauszahlungen, nochZuZahlenCent },
    auskehrung, gesellschafter: folgen, wege: wege(d, wissen),
    hinweise: hinweise(d, { gewinn: gewinnCent, folgen, auskehrung, sperrjahr: sperre, heute, satz: steuern.satz, satzAmAnfang: wissen.wert(`satz${jahrVon(d.aufloesung)}`) }),
    offen: Object.values(wissen.datei.werte).filter((w) => w.status === "offen").map((w) => w.text),
    quellen: Object.values(wissen.datei.quellen), nichtUnterstuetzt: LIQUIDATION_NICHT_UNTERSTUETZT,
  };
}
