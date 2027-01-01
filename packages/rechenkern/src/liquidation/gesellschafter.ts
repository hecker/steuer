/** Was jeder Gesellschafter bekommt und wie es bei ihm besteuert wird */
import { sperrfrist } from "../anteilstausch/sperrfrist.ts";
import { type Tag, jahrVon, tagAlsText } from "../gemeinsam/datum.ts";
import { type Cent, anteil, summe } from "../gemeinsam/geld.ts";
import { type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import { abgerundet, gewerbesteuer, vomHundert } from "../holding/steuern.ts";
import type { Liquidation, Liquidationsgesellschafter } from "./format.ts";
import { aufteilen, rechtsjahr } from "./steuern.ts";

export interface Auskehrung {
  gesamtCent: Cent;
  /** § 20 Abs. 1 Nr. 2 EStG, davon wird Kapitalertragsteuer einbehalten */
  kapitalertragCent: Cent;
  ausEinlagekontoCent: Cent;
  ausStammkapitalCent: Cent;
}

/**
 * Zuerst gilt das übrige Eigenkapital als verteilt, dann das Stammkapital, darin zuerst der Sonderausweis (BMF vom 26.08.2003, Rn. 12 bis 14).
 * Ohne Verbindung von Einlagekonto und Sonderausweis, das prüft der Leser.
 */
export function teileAuskehrung(betrag: Cent, stammkapital: Cent, einlagekonto: Cent, sonderausweis: Cent): Auskehrung {
  const kapital = Math.min(betrag, stammkapital);
  const uebrig = betrag - kapital;
  const ausEinlagekontoCent = Math.min(uebrig, einlagekonto);
  const ausSonderausweis = Math.min(kapital, sonderausweis);
  return { gesamtCent: betrag, kapitalertragCent: uebrig - ausEinlagekontoCent + ausSonderausweis, ausEinlagekontoCent, ausStammkapitalCent: kapital - ausSonderausweis };
}

export interface Steuerfolge {
  name: string;
  art: "mensch" | "gmbh";
  bekommtCent: Cent;
  kapitalertragCent: Cent;
  rueckzahlungCent: Cent;
  /** null bei Kirchensteuer: nicht gerechnet */
  kapitalertragsteuerCent: Cent | null;
  solidaritaetszuschlagCent: Cent | null;
  ueberweisungCent: Cent | null;
  anschaffungskostenCent: Cent;
  /** Rückzahlung minus Anschaffungskosten oder Buchwert */
  gewinnCent: Cent;
  /** Mensch: Teil, der mit dem persönlichen Steuersatz zählt. null: Verlust, dessen Abzug nicht geklärt ist */
  persoenlichZuVersteuernCent: Cent | null;
  freibetragCent: Cent;
  /** GmbH: Steuer auf die 5 %, wenn sie sonst weder Gewinn noch Verlust hat */
  holding: { zuVersteuernCent: Cent; satz: number; koerperschaftsteuerCent: Cent; solidaritaetszuschlagCent: Cent; gewerbesteuerCent: Cent; summeCent: Cent } | null;
  sperrfrist: { eingebrachtAm: Tag; ende: Tag; text: string } | null;
}

function privat(g: Liquidationsgesellschafter, gewinn: Cent, stammkapital: Cent, wissen: Wissen): { zaehlt: Cent | null; freibetrag: Cent } {
  if (gewinn < 0 && !g.verlustZaehlt) return { zaehlt: null, freibetrag: 0 };
  const teil = vomHundert(gewinn, wissen.wert("teileinkuenfte"));
  if (teil <= 0) return { zaehlt: teil, freibetrag: 0 };
  // Freibetrag und Grenze gelten für den steuerpflichtigen Teil (R 17 Abs. 9 EStR) und nur im Verhältnis der eigenen Anteile.
  const hoechstens = anteil(wissen.wert("freibetrag"), g.nennbetrag, stammkapital);
  const grenze = anteil(wissen.wert("freibetragGrenze"), g.nennbetrag, stammkapital);
  const freibetrag = Math.min(teil, Math.max(hoechstens - Math.max(teil - grenze, 0), 0));
  return { zaehlt: teil - freibetrag, freibetrag };
}

function holdingsteuer(g: Liquidationsgesellschafter, kapitalertrag: Cent, gewinn: Cent, jahr: number, wissen: Wissen): NonNullable<Steuerfolge["holding"]> {
  const kst = ladeWissen("koerperschaftsteuer", rechtsjahr(jahr));
  const zuVersteuern = vomHundert(kapitalertrag, kst.wert("nichtAbziehbarDividende")) + vomHundert(Math.max(gewinn, 0), kst.wert("nichtAbziehbarVerkauf"));
  const satz = wissen.wert(`satz${jahr}`);
  const koerperschaftsteuer = abgerundet(zuVersteuern, satz, kst.wert("rundung"));
  const soli = abgerundet(koerperschaftsteuer, kst.wert("soliSatz"), 1);
  const gewerbe = gewerbesteuer(zuVersteuern, g.hebesatz, rechtsjahr(jahr)).gewerbesteuer;
  return { zuVersteuernCent: zuVersteuern, satz, koerperschaftsteuerCent: koerperschaftsteuer, solidaritaetszuschlagCent: soli, gewerbesteuerCent: gewerbe, summeCent: koerperschaftsteuer + soli + gewerbe };
}

function warnung(g: Liquidationsgesellschafter, verteilung: Tag): Steuerfolge["sperrfrist"] {
  if (!g.eingebrachtAm) return null;
  const { ende } = sperrfrist(g.eingebrachtAm, verteilung, ladeWissen("anteilstausch", rechtsjahr(jahrVon(verteilung))));
  if (verteilung > ende) return null;
  return {
    eingebrachtAm: g.eingebrachtAm, ende,
    text: `Achtung, ${g.name}: Die Sperrfrist aus der Einbringung vom ${tagAlsText(g.eingebrachtAm)} läuft bis ${tagAlsText(ende)}. Die Schlussverteilung am ${tagAlsText(verteilung)} liegt darin. Der damalige Wertzuwachs wird dann rückwirkend versteuert, je volles Jahr ein Siebtel weniger (§ 22 UmwStG). Diese Steuer ist hier nicht enthalten.${g.art === "gmbh" ? " Nach einem Anteilstausch rechnet sie „anteilstausch“ mit dem Schritt „liquidation“." : ""} Klär das vor dem Beschluss mit einer Steuerberatung.`,
  };
}

export function steuerfolgen(d: Liquidation, a: Auskehrung, wissen: Wissen): Steuerfolge[] {
  const jahr = jahrVon(d.verteilung);
  const satz = ladeWissen("ausschuettung", rechtsjahr(jahr));
  const gewichte = d.gesellschafter.map((g) => g.nennbetrag);
  const betraege = aufteilen(a.gesamtCent, gewichte);
  const ertraege = aufteilen(a.kapitalertragCent, gewichte);
  return d.gesellschafter.map((g, i) => {
    const bekommt = betraege[i] ?? 0;
    const kapitalertrag = ertraege[i] ?? 0;
    const rueckzahlung = bekommt - kapitalertrag;
    const gewinn = rueckzahlung - g.anschaffungskosten;
    const kest = g.kirchensteuer ? null : vomHundert(kapitalertrag, satz.wert("kapitalertragsteuer"));
    const soli = kest === null ? null : abgerundet(kest, satz.wert("soliSatz"), 1);
    const p = g.art === "mensch" ? privat(g, gewinn, d.stammkapital, wissen) : { zaehlt: 0, freibetrag: 0 };
    return {
      name: g.name, art: g.art, bekommtCent: bekommt, kapitalertragCent: kapitalertrag, rueckzahlungCent: rueckzahlung,
      kapitalertragsteuerCent: kest, solidaritaetszuschlagCent: soli, ueberweisungCent: kest === null || soli === null ? null : bekommt - summe([kest, soli]),
      anschaffungskostenCent: g.anschaffungskosten, gewinnCent: gewinn, persoenlichZuVersteuernCent: p.zaehlt, freibetragCent: p.freibetrag,
      holding: g.art === "gmbh" ? holdingsteuer(g, kapitalertrag, gewinn, jahr, wissen) : null,
      sperrfrist: warnung(g, d.verteilung),
    };
  });
}
