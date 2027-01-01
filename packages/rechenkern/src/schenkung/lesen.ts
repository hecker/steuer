import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { type Tag, jahrVon, plusTage, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, anteil, summe } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import {
  type FruehererErwerb, SCHENKUNG_AUSSCHLUESSE, SCHENKUNG_FORMAT, type SchenkungAusschluss, type Schenkungsdatei, URKUNDEN, VERHAELTNISSE, type Verhaeltnis,
} from "./format.ts";
import { leseAdoption } from "./adoption.ts";
import { leseFirmenanteil } from "./firmenanteil-lesen.ts";
import { leseAusland } from "./ausland.ts";
import { leseGegenstaende, lesePflege, lesePosition, leseZugewinn } from "./befreiung-lesen.ts";
import { leseAbzugszeile, leseErklaerung, lesePositionszeile } from "./erklaerung.ts";
import { leseAbzug, leseImmobilie } from "./immobilie-lesen.ts";
import { versorgungsfreibetrag, zeitraumBeginn } from "./tarif.ts";
import { leseVersorgung } from "./versorgung.ts";

/** So lange nach dem Tod des Vaters gilt ein Kind noch als seines (§ 1593 BGB). Wer bis dahin geboren wird, kann erben (§ 1923 Abs. 2 BGB). */
const TAGE_BIS_GEBURT = 300;

function leseFrueheren(l: HoldingLeser): FruehererErwerb {
  const am = l.tag("am");
  const wert = l.groesserNull("wert");
  const steuer = l.positiv("steuer");
  const gleich = l.antwort("gleichesVerhaeltnis");
  const davor = l.antwort("davorNochMehr");
  let freibetragVerbraucht: Cent | null = null;
  if (l.hat("freibetragVerbraucht")) freibetragVerbraucht = l.positiv("freibetragVerbraucht");
  else if (!gleich || davor) {
    l.melde("„freibetragVerbraucht“ fehlt. War das Verhältnis damals ein anderes oder gab es davor noch weitere Erwerbe, braucht das Programm den Freibetrag aus dem damaligen Bescheid.");
  }
  if (freibetragVerbraucht !== null && freibetragVerbraucht > wert) l.melde("„freibetragVerbraucht“ ist höher als „wert“.");
  return { am, wert, steuer, freibetragVerbraucht };
}

function leseErbfallkosten(l: HoldingLeser, hoechstens: Cent): { nachgewiesen: Cent; pauschale: Cent } {
  const kosten = { nachgewiesen: l.positiv("nachgewiesen"), pauschale: l.positiv("pauschale") };
  if (kosten.pauschale > hoechstens) l.melde(`„pauschale“ darf höchstens ${alsText(hoechstens)} sein. Den Betrag gibt es nur einmal je Erbfall. Mehrere Erben teilen ihn.`);
  l.unbekannteFelder();
  return kosten;
}

export function leseSchenkung(inhalt: string, heute: Tag): Schenkungsdatei {
  const daten = leseJson(inhalt);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Datei muss ein JSON-Objekt sein.");
  if (daten["format"] !== SCHENKUNG_FORMAT) throw new SteuernFehler(`„format“ muss "${SCHENKUNG_FORMAT}" sein.`);
  const fehler: string[] = [];
  const l = new HoldingLeser(daten, "Datei", fehler);
  l.roh("format");
  const art = l.auswahl("art", ["schenkung", "erbfall"]);
  const am = l.tag("am");
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  const wissen = ladeWissen("schenkung", jahrVon(am));
  const erbfall = art === "erbfall";
  const verhaeltnis = l.auswahl("verhaeltnis", Object.keys(VERHAELTNISSE) as Verhaeltnis[]);
  const immobilien = l.hat("immobilien") ? l.liste("immobilien", (i) => leseImmobilie(i, { art, am, verhaeltnis }, heute)) : [];

  const ausland = l.hat("ausland") ? leseAusland(l.abschnitt("ausland"), { art, am }, heute) : null;

  const erklaerung = l.hat("erklaerung") ? leseErklaerung(l.abschnitt("erklaerung"), art) : null;

  const datei: Schenkungsdatei = {
    art, am, verhaeltnis, immobilien, ausland, erklaerung,
    adoption: l.hat("adoption") ? leseAdoption(l.abschnitt("adoption"), { am, verhaeltnis }) : null,
    von: l.text("von"),
    an: l.text("an"),
    bekanntSeit: erbfall || l.hat("bekanntSeit") ? l.tag("bekanntSeit") : am,
    urkunde: l.auswahl("urkunde", URKUNDEN),
    auslandsvermoegen: l.antwort("auslandsvermoegen"),
    positionen: l.liste("positionen", (p) => ({ ...lesePosition(p, art), formular: lesePositionszeile(p, erklaerung) })),
    gegenstaende: l.hat("gegenstaende") ? leseGegenstaende(l.abschnitt("gegenstaende")) : null,
    pflege: l.hat("pflege") ? lesePflege(l.abschnitt("pflege")) : null,
    zugewinn: l.hat("zugewinn") ? leseZugewinn(l.abschnitt("zugewinn"), { art, am, verhaeltnis }) : null,
    steuerUebernahme: l.jaNein("steuerUebernahme", false),
    firmenanteil: l.hat("firmenanteil") ? leseFirmenanteil(l.abschnitt("firmenanteil"), am, heute, wissen.wert("lohnsummeAbMehrAls1")) : null,
    abzuege: l.liste("abzuege", (p) => {
      const abzug = leseAbzug(p, immobilien.length > 0 || ausland !== null || l.hat("firmenanteil"));
      return { ...abzug, formular: leseAbzugszeile(p, erklaerung, abzug.art) };
    }),
    erbfallkosten: erbfall ? leseErbfallkosten(l.abschnitt("erbfallkosten"), wissen.wert("erbfallkostenPauschale")) : null,
    geburtstag: null,
    versorgung: null,
    fruehere: l.liste("fruehere", leseFrueheren).sort((a, b) => (a.am < b.am ? -1 : 1)),
  };
  if (erbfall && datei.verhaeltnis === "kind") {
    datei.geburtstag = l.tag("geburtstag");
    if (datei.geburtstag > heute) l.melde(`Der Geburtstag ${tagAlsText(datei.geburtstag)} liegt in der Zukunft.`);
    else if (datei.geburtstag > plusTage(am, TAGE_BIS_GEBURT)) l.melde(`Der Geburtstag ${tagAlsText(datei.geburtstag)} liegt mehr als ${TAGE_BIS_GEBURT} Tage nach dem Todestag. Bitte prüfen. Stimmt er, wird der Fall nicht unterstützt.`);
  }
  if (erbfall && (datei.verhaeltnis === "kind" || datei.verhaeltnis === "ehepartner")) {
    const bezuege = l.antwort("versorgungsbezuege");
    // Ohne diesen Freibetrag, z. B. bei einem Kind ab 27, gibt es nichts zu kürzen.
    if (bezuege && versorgungsfreibetrag(datei, wissen) > 0) {
      if (l.hat("versorgung")) datei.versorgung = leseVersorgung(l.abschnitt("versorgung"), am, heute, datei.verhaeltnis === "kind");
      else l.melde("„versorgung“ fehlt: Versorgung wegen des Todes kürzt einen Freibetrag (§ 17 ErbStG). Trag dort alles ein: Witwen-, Witwer- oder Waisenrente, Beamtenversorgung, Rente aus einem Versorgungswerk, Betriebsrente für Hinterbliebene und einmalige Zahlungen wie Sterbegeld.");
    } else if (bezuege && l.hat("versorgung")) l.roh("versorgung");
  }
  if (datei.urkunde === "testament-eroeffnet" && !erbfall) l.melde("„testament-eroeffnet“ gibt es nur im Erbfall.");
  if (datei.urkunde === "deutscher-notar" && erbfall) l.melde("„deutscher-notar“ gibt es nur bei einer Schenkung. Im Erbfall zählt nur, ob ein Testament oder Erbvertrag in Deutschland eröffnet wurde: dann „testament-eroeffnet“, sonst „keine“. Ein Notar, der nur den Erbschein beantragt hat, zählt nicht.");
  if (datei.firmenanteil) {
    const dazu = [datei.gegenstaende && "gegenstaende", datei.pflege && "pflege", datei.zugewinn && "zugewinn", datei.steuerUebernahme && "steuerUebernahme", datei.positionen.some((p) => p.steuerfrei) && "steuerfrei"].filter((x) => x);
    if (dazu.length > 0) l.melde(`Ein Firmenanteil zusammen mit ${dazu.map((x) => `„${x}“`).join(", ")} wird noch nicht unterstützt: Wie sich das und die Befreiung für Firmenvermögen gegenseitig beeinflussen, rechnet das Programm nicht. ${datei.steuerUebernahme ? "Mit übernommener Steuer ist die Rechnung nur mit einer Steuerberatung sicher. Ohne diese Angabe wäre die Steuer zu niedrig gerechnet." : "Für eine erste Schätzung lass diese Angaben weg und trag Hausrat und andere Gegenstände mit vollem Wert unter „positionen“ ein. Die Steuer ist dann eher zu hoch gerechnet. Genau rechnet es das Finanzamt oder eine Steuerberatung."}`);
    if (erklaerung) l.melde("„erklaerung“ zusammen mit „firmenanteil“ wird nicht unterstützt: Die Zeilen und die Anlage für Firmenvermögen fehlen. Lass „erklaerung“ und „formular“ weg, dann rechnet das Programm die Steuer.");
    if (ausland) l.melde("Ein Firmenanteil zusammen mit „ausland“ wird nicht unterstützt: Wie die Befreiung für Firmenvermögen auf den Höchstbetrag der Anrechnung wirkt, ist für uns nicht amtlich belegt. Weglassen darfst du die Immobilie oder Steuer im Ausland nicht. Die Rechnung ist nur mit einer Steuerberatung sicher.");
    if (!erbfall && datei.urkunde === "keine") l.melde("Ein Anteil an einer GmbH geht nur mit Notar über (§ 15 Abs. 3 GmbHG). „urkunde“ muss \"deutscher-notar\" oder \"ausland\" sein.");
    if (!erbfall && datei.abzuege.some((a) => a.art === "allgemein")) l.melde("Bei einer Schenkung mit Firmenanteil gehen unter „abzuege“ nur „kosten“ und „position“. Zahlt der Empfänger etwas dafür oder übernimmt er Schulden, wird das nicht unterstützt.");
  }
  if (immobilien.filter((i) => i.familienheim).length > 1) l.melde("Mehr als ein Familienheim wird nicht unterstützt. Hauptsächlich leben kann man nur in einer Wohnung. Trag bei den anderen Immobilien „familienheim“ null ein.");
  if (erbfall && datei.abzuege.some((a) => a.art === "kosten")) l.melde("„kosten“ gibt es nur bei einer Schenkung. Kosten im Erbfall gehören zu „erbfallkosten“.");
  if (immobilien.length > 0 && !erbfall && datei.urkunde !== "deutscher-notar") l.melde("Wer eine Immobilie in Deutschland verschenkt, braucht dafür einen Notar (§ 311b BGB). Trag bei „urkunde“ „deutscher-notar“ ein. Andere Wege werden nicht unterstützt.");
  const geschenke = datei.positionen.filter((p) => p.steuerfrei);
  if (geschenke.length > 0 && geschenke.length === datei.positionen.length && !datei.gegenstaende && immobilien.length === 0 && !ausland) l.melde("Alle „positionen“ sind als steuerfrei markiert. Dann gibt es hier nichts zu rechnen.");
  if (geschenke.length > 0 && datei.abzuege.some((a) => a.art !== "kosten")) l.melde("„steuerfrei“ bei „positionen“ geht nicht zusammen mit „abzuege“. Ein Abzug, der zu etwas Steuerfreiem gehört, zählt nicht, und das teilt das Programm hier nicht auf.");
  if (datei.pflege && datei.zugewinn) l.melde("„pflege“ und „zugewinn“ zusammen werden nicht unterstützt: Ob der Freibetrag für Pflege den Ausgleich kürzt, ist für uns nicht amtlich belegt. Ohne „pflege“ rechnet das Programm eine Obergrenze.");
  if (ausland && !datei.auslandsvermoegen) l.melde("Mit „ausland“ muss „auslandsvermoegen“ true sein.");
  if (ausland && ausland.steuern.length > 0 && (datei.zugewinn || datei.pflege || datei.steuerUebernahme)) l.melde("„steuern“ unter „ausland“ zusammen mit „zugewinn“, „pflege“ oder „steuerUebernahme“ wird nicht unterstützt. Wie der Höchstbetrag dann zu rechnen ist, ist für uns nicht amtlich belegt. Ohne „steuern“ rechnet das Programm eine Obergrenze.");
  const geschenkInEhe = datei.zugewinn && datei.fruehere.find((f) => f.am >= (datei.zugewinn?.beginn ?? am));
  if (geschenkInEhe) l.melde(`Unter „fruehere“ steht ein Geschenk des Verstorbenen vom ${tagAlsText(geschenkInEhe.am)}, also aus der Zeit des Zugewinns. Es kann auf den Ausgleich angerechnet werden und ändert auch alte Schenkungsteuer (§ 1380 BGB, § 29 Abs. 1 Nr. 3 ErbStG). Das wird nicht unterstützt. Ohne „zugewinn“ rechnet das Programm eine Obergrenze.`);
  if (datei.positionen.length === 0 && immobilien.length === 0 && !datei.firmenanteil && !datei.gegenstaende && !ausland) l.melde("„positionen“ ist leer. Was wurde geschenkt oder geerbt?");
  if (am > heute && erbfall) l.melde(`Der Todestag ${tagAlsText(am)} liegt in der Zukunft.`);
  if (datei.bekanntSeit < am) l.melde("„bekanntSeit“ liegt vor „am“.");
  for (const f of datei.fruehere) {
    if (f.am > am) l.melde(`Der Erwerb vom ${tagAlsText(f.am)} ist nicht früher als der vom ${tagAlsText(am)}.`);
    if (f.am === am) l.melde("Was am selben Tag kam, gehört zusammen unter „positionen“.");
  }

  if (fehler.length === 0) {
    const beginn = zeitraumBeginn(am, wissen);
    if (datei.steuerUebernahme && datei.fruehere.some((x) => x.am >= beginn)) l.melde("„steuerUebernahme“ zusammen mit früheren Erwerben aus den letzten zehn Jahren wird nicht unterstützt. Wie beides zusammen zu rechnen ist, ist für uns nicht amtlich belegt.");
    if (datei.ausland?.steuern.some((s) => s.staat === "US") && datei.fruehere.some((x) => x.am >= beginn)) l.melde("Steuer der USA zusammen mit früheren Erwerben aus den letzten zehn Jahren wird nicht unterstützt (Art. 11 Abs. 5 des Abkommens).");
    for (const f of datei.fruehere.filter((x) => x.am >= beginn && x.freibetragVerbraucht === null)) {
      const davor = datei.fruehere.find((x) => x.am < beginn && x.am >= zeitraumBeginn(f.am, wissen));
      if (davor) l.melde(`Beim Erwerb vom ${tagAlsText(f.am)} fehlt „freibetragVerbraucht“. Der Erwerb vom ${tagAlsText(davor.am)} zählt heute nicht mehr mit, hat damals aber schon Freibetrag verbraucht. Trag ein, wie viel Freibetrag für den Erwerb vom ${tagAlsText(f.am)} noch übrig war, laut Bescheid oder Steuerberatung. War nichts mehr übrig: "0,00".`);
    }
  }

  const a = l.abschnitt("ausschluss");
  for (const [frage, text] of Object.entries(SCHENKUNG_AUSSCHLUESSE) as [SchenkungAusschluss, string][]) if (a.antwort(frage)) fehler.push(`Nicht unterstützt: ${text}`);
  a.unbekannteFelder();
  l.unbekannteFelder();
  // Der Wert eines Firmenanteils steht hier noch nicht fest, deshalb prüft ihn erst die Verteilung der Schulden.
  if (fehler.length === 0 && !datei.firmenanteil && summe(datei.abzuege.map((p) => p.betrag)) >= summe([...datei.positionen.map((p) => p.betrag), datei.gegenstaende?.hausrat ?? 0, datei.gegenstaende?.andere ?? 0, ...immobilien.map((i) => anteil(i.wert, i.anteil.zaehler, i.anteil.nenner) - summe(i.schulden.map((s) => s.betrag))), ...(ausland?.vermoegen ?? []).map((v) => v.wert - summe(v.schulden.map((s) => s.betrag)))])) {
    fehler.push("Die Abzüge sind so hoch wie der Erwerb oder höher. Es bleibt nichts zu versteuern. Solche Fälle werden nicht unterstützt.");
  }
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  return datei;
}
