import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { type Tag, jahrVon, plusTage, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, summe } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import {
  ABZUG_ARTEN, type Abzug, type AbzugArt, type Erwerbsposten, type FruehererErwerb, SCHENKUNG_AUSSCHLUESSE, SCHENKUNG_FORMAT, type SchenkungAusschluss, type Schenkungsdatei, URKUNDEN, VERHAELTNISSE, type Verhaeltnis,
} from "./format.ts";
import { leseFirmenanteil } from "./firmenanteil-lesen.ts";
import { versorgungsfreibetrag, zeitraumBeginn } from "./tarif.ts";

/** So lange nach dem Tod des Vaters gilt ein Kind noch als seines (§ 1593 BGB). Wer bis dahin geboren wird, kann erben (§ 1923 Abs. 2 BGB). */
const TAGE_BIS_GEBURT = 300;

const posten = (l: HoldingLeser): Erwerbsposten => ({ was: l.text("was"), betrag: l.groesserNull("betrag") });

/** Ohne Firmenanteil wird kein Abzug gekürzt, dann braucht es die Art nicht. */
const leseAbzug = (l: HoldingLeser, mitArt: boolean): Abzug => ({ ...posten(l), art: mitArt || l.hat("art") ? l.auswahl("art", Object.keys(ABZUG_ARTEN) as AbzugArt[]) : "allgemein" });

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

  const datei: Schenkungsdatei = {
    art, am,
    von: l.text("von"),
    an: l.text("an"),
    bekanntSeit: erbfall || l.hat("bekanntSeit") ? l.tag("bekanntSeit") : am,
    verhaeltnis: l.auswahl("verhaeltnis", Object.keys(VERHAELTNISSE) as Verhaeltnis[]),
    urkunde: l.auswahl("urkunde", URKUNDEN),
    auslandsvermoegen: l.antwort("auslandsvermoegen"),
    positionen: l.liste("positionen", posten),
    firmenanteil: l.hat("firmenanteil") ? leseFirmenanteil(l.abschnitt("firmenanteil"), am, heute, wissen.wert("lohnsummeAbMehrAls1")) : null,
    abzuege: l.liste("abzuege", (p) => leseAbzug(p, l.hat("firmenanteil"))),
    erbfallkosten: erbfall ? leseErbfallkosten(l.abschnitt("erbfallkosten"), wissen.wert("erbfallkostenPauschale")) : null,
    geburtstag: null,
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
      l.melde("Versorgung wegen des Todes kürzt einen Freibetrag: Witwen-, Witwer- oder Waisenrente, Beamtenversorgung, Rente aus einem Versorgungswerk, Betriebsrente für Hinterbliebene und einmalige Zahlungen wie Sterbegeld. Den Wert rechnet das Programm nicht (§ 17 ErbStG). Das wird nicht unterstützt.");
    }
  }
  if (datei.urkunde === "testament-eroeffnet" && !erbfall) l.melde("„testament-eroeffnet“ gibt es nur im Erbfall.");
  if (datei.urkunde === "deutscher-notar" && erbfall) l.melde("„deutscher-notar“ gibt es nur bei einer Schenkung. Im Erbfall zählt nur, ob ein Testament oder Erbvertrag in Deutschland eröffnet wurde: dann „testament-eroeffnet“, sonst „keine“. Ein Notar, der nur den Erbschein beantragt hat, zählt nicht.");
  if (datei.firmenanteil) {
    if (!erbfall && datei.urkunde === "keine") l.melde("Ein Anteil an einer GmbH geht nur mit Notar über (§ 15 Abs. 3 GmbHG). „urkunde“ muss \"deutscher-notar\" oder \"ausland\" sein.");
    if (!erbfall && datei.abzuege.some((a) => a.art === "allgemein")) l.melde("Bei einer Schenkung mit Firmenanteil gehen unter „abzuege“ nur „kosten“ und „position“. Zahlt der Empfänger etwas dafür oder übernimmt er Schulden, wird das nicht unterstützt.");
  }
  if (erbfall && datei.abzuege.some((a) => a.art === "kosten")) l.melde("„kosten“ gibt es nur bei einer Schenkung. Kosten im Erbfall gehören zu „erbfallkosten“.");
  if (datei.positionen.length === 0 && !datei.firmenanteil) l.melde("„positionen“ ist leer. Was wurde geschenkt oder geerbt?");
  if (am > heute && erbfall) l.melde(`Der Todestag ${tagAlsText(am)} liegt in der Zukunft.`);
  if (datei.bekanntSeit < am) l.melde("„bekanntSeit“ liegt vor „am“.");
  for (const f of datei.fruehere) {
    if (f.am > am) l.melde(`Der Erwerb vom ${tagAlsText(f.am)} ist nicht früher als der vom ${tagAlsText(am)}.`);
    if (f.am === am) l.melde("Was am selben Tag kam, gehört zusammen unter „positionen“.");
  }

  if (fehler.length === 0) {
    const beginn = zeitraumBeginn(am, wissen);
    for (const f of datei.fruehere.filter((x) => x.am >= beginn && x.freibetragVerbraucht === null)) {
      const davor = datei.fruehere.find((x) => x.am < beginn && x.am >= zeitraumBeginn(f.am, wissen));
      if (davor) l.melde(`Beim Erwerb vom ${tagAlsText(f.am)} fehlt „freibetragVerbraucht“. Der Erwerb vom ${tagAlsText(davor.am)} zählt heute nicht mehr mit, hat damals aber schon Freibetrag verbraucht. Trag ein, wie viel Freibetrag für den Erwerb vom ${tagAlsText(f.am)} noch übrig war, laut Bescheid oder Steuerberatung. War nichts mehr übrig: "0,00".`);
    }
  }

  const a = l.abschnitt("ausschluss");
  for (const [frage, text] of Object.entries(SCHENKUNG_AUSSCHLUESSE) as [SchenkungAusschluss, string][]) if (a.antwort(frage)) fehler.push(`Nicht unterstützt: ${text}`);
  a.unbekannteFelder();
  l.unbekannteFelder();
  if (fehler.length === 0 && !datei.firmenanteil && datei.abzuege.length > 0 && summe(datei.abzuege.map((p) => p.betrag)) >= summe(datei.positionen.map((p) => p.betrag))) {
    fehler.push("Die Abzüge sind so hoch wie der Erwerb oder höher. Es bleibt nichts zu versteuern. Solche Fälle werden nicht unterstützt.");
  }
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  return datei;
}
