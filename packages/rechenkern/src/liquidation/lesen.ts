import { jahrestag } from "../anteilstausch/sperrfrist.ts";
import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { type Tag, jahrVon, plusTage, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { alsText, summe } from "../gemeinsam/geld.ts";
import { type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import {
  LIQUIDATION_AUSSCHLUESSE, LIQUIDATION_FORMAT, type Liquidation, type LiquidationAusschluss, type Liquidationsgesellschafter, type Liquidationsvorgang, SCHULD_ARTEN, STICHTAGE, type Schuld, VERMOEGEN_ARTEN, VORGANG_ARTEN, type Vermoegen,
} from "./format.ts";
import { rechtsjahr } from "./steuern.ts";

const HEBESATZ_HOECHST = 1000;

function leseVermoegen(l: HoldingLeser): Vermoegen {
  const name = l.text("name");
  const art = l.auswahl("art", VERMOEGEN_ARTEN);
  const buchwert = l.positiv("buchwert");
  const eroeffnung = l.hat("niedrigererWert") ? l.positiv("niedrigererWert") : buchwert;
  if (eroeffnung > buchwert) l.melde("„niedrigererWert“ ist höher als „buchwert“. Über den Buchwert darf die Eröffnungsbilanz nicht gehen.");
  if (art === "bank" && eroeffnung !== buchwert) l.melde("Ein Bankkonto hat keinen niedrigeren Wert.");
  return { name, art, buchwert, eroeffnung };
}

const leseSchuld = (l: HoldingLeser): Schuld => ({ name: l.text("name"), art: l.auswahl("art", SCHULD_ARTEN), betrag: l.groesserNull("betrag") });

function leseVorgang(l: HoldingLeser): Liquidationsvorgang {
  const art = l.auswahl("art", VORGANG_ARTEN);
  const datum = l.tag("datum");
  const bezahltAm = (): Tag => {
    const t = l.hat("bezahltAm") ? l.tag("bezahltAm") : datum;
    if (t < datum) l.melde("„bezahltAm“ liegt vor „datum“. Anzahlungen werden nicht unterstützt.");
    return t;
  };
  switch (art) {
    case "einzug": case "abwertung":
      return { art, datum, posten: l.text("posten"), betrag: l.groesserNull("betrag") };
    case "zahlung":
      return { art, datum, posten: l.text("posten"), betrag: l.groesserNull("betrag"), umsatzsteuer: l.hat("umsatzsteuer") ? l.positiv("umsatzsteuer") : 0 };
    case "aufloesung-rueckstellung":
      return { art, datum, posten: l.text("posten"), betrag: l.groesserNull("betrag"), zaehltFuerSteuer: l.antwort("zaehltFuerSteuer") };
    case "verkauf":
      return { art, datum, posten: l.text("posten"), netto: l.groesserNull("netto"), umsatzsteuer: l.positiv("umsatzsteuer"), bezahltAm: bezahltAm() };
    case "ertrag": case "kosten":
      return { art, datum, was: l.text("was"), netto: l.groesserNull("netto"), umsatzsteuer: l.positiv("umsatzsteuer"), bezahltAm: bezahltAm(), zaehltFuerSteuer: l.antwort("zaehltFuerSteuer") };
    default:
      return { art, datum, betrag: l.groesserNull("betrag") };
  }
}

function leseGesellschafter(l: HoldingLeser, stammkapital: number, wissen: Wissen, mindesthebesatz: number): Liquidationsgesellschafter {
  const name = l.text("name");
  const art = l.auswahl("art", ["mensch", "gmbh"]);
  const nennbetrag = l.groesserNull("nennbetrag");
  const mensch = art === "mensch";
  const anschaffungskosten = l.positiv(mensch ? "anschaffungskosten" : "buchwert");
  if (!l.hat("eingebrachtAm")) l.melde("„eingebrachtAm“ fehlt: Tag, an dem die Anteile durch einen Anteilstausch oder die Einbringung eines Betriebs unter dem wahren Wert entstanden oder in die Holding kamen, sonst null.");
  const eingebrachtAm = l.roh("eingebrachtAm") === null ? null : l.tag("eingebrachtAm");
  const grenze = wissen.wert(mensch ? "anteilPrivat" : "schachtelGewerbesteuer");
  if (nennbetrag * 100 < stammkapital * grenze) l.melde(`${name} hält weniger als ${grenze} %. Dafür gelten andere Regeln, das wird nicht unterstützt.`);
  let hebesatz = 0;
  if (!mensch) {
    hebesatz = l.ganzeZahl("hebesatz", mindesthebesatz, HEBESATZ_HOECHST);
    l.nur("anteilSeitJahresbeginn", true, `${name} hielt den Anteil nicht schon am 1. Januar des Jahres der Schlussverteilung. Ob der Kapitalertrag dann steuerfrei ist, ist nicht sicher (§ 8b Abs. 4 KStG, § 9 Nr. 2a GewStG). Das wird nicht unterstützt.`);
  }
  return {
    name, art, nennbetrag, anschaffungskosten, eingebrachtAm, hebesatz,
    kirchensteuer: mensch && l.antwort("kirchensteuer"),
    verlustZaehlt: mensch && l.antwort("verlustZaehlt"),
  };
}

function leseHebesaetze(l: HoldingLeser, von: number, bis: number): Map<number, number> {
  const ergebnis = new Map<number, number>();
  for (let jahr = von; jahr <= bis; jahr++) {
    ergebnis.set(jahr, l.ganzeZahl(String(jahr), ladeWissen("gewerbesteuer", rechtsjahr(jahr)).wert("mindesthebesatz"), HEBESATZ_HOECHST));
  }
  l.unbekannteFelder();
  return ergebnis;
}

function pruefeTage(l: HoldingLeser, d: { letzterAbschluss: Tag; beschluss: Tag; aufloesung: Tag; aufruf: Tag; verteilung: Tag }, wissen: Wissen): void {
  const { letzterAbschluss, beschluss, aufloesung, aufruf, verteilung } = d;
  if (beschluss > aufloesung) l.melde("Der Beschluss liegt nach der Auflösung. Er wirkt nicht rückwirkend.");
  if (letzterAbschluss !== plusTage(aufloesung, -1)) {
    l.melde(`Der letzte Abschluss muss auf den Tag vor der Auflösung lauten, hier ${tagAlsText(plusTage(aufloesung, -1))}. Mitten im Jahr braucht es dafür ein kurzes Geschäftsjahr bis zur Auflösung (R 11 Abs. 1 KStR). Ohne dieses wird der Fall nicht unterstützt.`);
  }
  if (aufruf < aufloesung) l.melde("Der Gläubigeraufruf liegt vor der Auflösung. Dann ist nicht sicher, dass das Sperrjahr läuft. Das wird nicht unterstützt.");
  const ende = jahrestag(aufruf, wissen.wert("sperrjahr"));
  if (verteilung <= ende) l.melde(`Verteilen darfst du frühestens am ${tagAlsText(plusTage(ende, 1))}. Das Sperrjahr läuft bis ${tagAlsText(ende)} (§ 73 Abs. 1 GmbHG). Wer früher verteilt, haftet als Liquidator persönlich.`);
  const spaetestens = plusTage(jahrestag(aufloesung, wissen.wert("besteuerungszeitraum")), -1);
  if (verteilung > spaetestens) l.melde(`Die Liquidation dauert länger als drei Jahre, also über den ${tagAlsText(spaetestens)} hinaus. Dann teilt das Finanzamt sie in mehrere Zeiträume. Das wird nicht unterstützt.`);
}

export function leseLiquidation(inhalt: string): Liquidation {
  const daten = leseJson(inhalt);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Datei muss ein JSON-Objekt sein.");
  if (daten["format"] !== LIQUIDATION_FORMAT) throw new SteuernFehler(`„format“ muss "${LIQUIDATION_FORMAT}" sein.`);
  const fehler: string[] = [];
  const l = new HoldingLeser(daten, "Datei", fehler);
  l.roh("format");
  const aufloesung = l.tag("aufloesung");
  const verteilung = l.tag("verteilung");
  const letzterAbschluss = l.tag("letzterAbschluss");
  const beschluss = l.tag("beschluss");
  const aufruf = l.tag("glaeubigeraufruf");
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  const wissen = ladeWissen("liquidation", jahrVon(aufloesung));
  pruefeTage(l, { letzterAbschluss, beschluss, aufloesung, aufruf, verteilung }, wissen);
  if (fehler.length > 0) throw new SteuernFehler(fehler);

  const stammkapital = l.groesserNull("stammkapital");
  const mindesthebesatz = ladeWissen("gewerbesteuer", rechtsjahr(jahrVon(verteilung))).wert("mindesthebesatz");
  const datei: Liquidation = {
    firma: l.text("firma"), rechtsform: l.auswahl("rechtsform", ["gmbh", "ug"]), stammkapital,
    einlagekonto: l.positiv("einlagekonto"), sonderausweis: l.positiv("sonderausweis"),
    verlustvortragKoerperschaftsteuer: l.positiv("verlustvortragKoerperschaftsteuer"), verlustvortragGewerbesteuer: l.positiv("verlustvortragGewerbesteuer"),
    hebesaetze: leseHebesaetze(l.abschnitt("hebesaetze"), jahrVon(aufloesung), jahrVon(verteilung)),
    beschluss, aufloesung, glaeubigeraufruf: aufruf, verteilung,
    abschluesse: l.auswahl("abschluesse", STICHTAGE),
    vermoegen: l.liste("vermoegen", leseVermoegen),
    schulden: l.liste("schulden", leseSchuld),
    vorgaenge: l.liste("vorgaenge", leseVorgang),
    gesellschafter: l.liste("gesellschafter", (g) => leseGesellschafter(g, stammkapital, wissen, mindesthebesatz)),
  };
  const mindest = ladeWissen("jahresabschluss", rechtsjahr(jahrVon(aufloesung))).wert("mindeststammkapital");
  if (datei.rechtsform === "gmbh" && stammkapital < mindest) l.melde(`Eine GmbH hat mindestens ${alsText(mindest)} Stammkapital. Trag das ganze Stammkapital ein, oder "ug" als Rechtsform.`);
  if (datei.einlagekonto > 0 && datei.sonderausweis > 0) l.melde("Einlagekonto und Sonderausweis können nicht beide über 0,00 liegen, sie werden verrechnet (§ 28 Abs. 3 KStG). Bitte im letzten Bescheid nachsehen.");
  if (datei.sonderausweis > stammkapital) l.melde("Der Sonderausweis ist höher als das Stammkapital.");
  const anteile = summe(datei.gesellschafter.map((g) => g.nennbetrag));
  if (anteile !== stammkapital) l.melde(`Die Nennbeträge der Gesellschafter ergeben ${alsText(anteile)}, das Stammkapital ist ${alsText(stammkapital)}.`);
  const namen = [...datei.vermoegen, ...datei.schulden].map((p) => p.name);
  for (const doppelt of new Set(namen.filter((n, i) => namen.indexOf(n) !== i))) l.melde(`Der Name „${doppelt}“ kommt bei Vermögen und Schulden mehrmals vor. Jeder Posten braucht einen eigenen Namen.`);
  const personen = datei.gesellschafter.map((g) => g.name);
  if (new Set(personen).size !== personen.length) l.melde("Ein Gesellschafter kommt mehrmals vor. Bitte seine Geschäftsanteile zusammenzählen.");

  const a = l.abschnitt("ausschluss");
  for (const [frage, text] of Object.entries(LIQUIDATION_AUSSCHLUESSE) as [LiquidationAusschluss, string][]) if (a.antwort(frage)) fehler.push(`Nicht unterstützt: ${text}`);
  a.unbekannteFelder();
  l.unbekannteFelder();
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  return datei;
}
