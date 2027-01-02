import { type Tag, jahrVon, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, anteil, summe } from "../gemeinsam/geld.ts";
import { type Quelle, type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import type { Gegenstaende, Pflege, Vermoegensstand, Zugewinn } from "./befreiung-format.ts";
import type { Schenkungsdatei, Steuerklasse } from "./format.ts";
import type { Rechenschritt } from "./schenkung.ts";

const THEMA = "schenkung-befreiung";
export const befreiungswissen = (am: Tag): Wissen => ladeWissen(THEMA, jahrVon(am));

/** Jahresdurchschnitt in Zehnteln, 2020 = 100,0. null, wenn er noch nicht im Wissen steht. */
export const verbraucherpreisindex = (jahr: number, erwerbsjahr: number): number | null => ladeWissen(THEMA, erwerbsjahr).datei.verbraucherpreisindex?.[String(jahr)] ?? null;

/** Zugunsten des Steuerpflichtigen auf volle Euro (H E 10.1 „Abrundung/Aufrundung“) */
const aufVolleEuro = (cent: Cent): Cent => Math.ceil(cent / 100) * 100;

/** Hausrat und andere Gegenstände mit ihrem steuerfreien Teil (§ 13 Abs. 1 Nr. 1 ErbStG). Schulden kürzt das nicht (R E 10.10 Abs. 2 Satz 2). */
export function rechneGegenstaende(g: Gegenstaende, klasse: Steuerklasse, wissen: Wissen): { befreitCent: Cent; schritte: Rechenschritt[] } {
  const frei: [string, Cent][] = klasse === 1
    ? [["Hausrat", Math.min(g.hausrat, wissen.wert("hausratKlasse1"))], ["andere Gegenstände", Math.min(g.andere, wissen.wert("gegenstaendeKlasse1"))]]
    : [["Hausrat und andere Gegenstände", Math.min(g.hausrat + g.andere, wissen.wert("gegenstaendeKlasse23"))]];
  return {
    befreitCent: summe(frei.map(([, f]) => f)),
    schritte: [
      ...(g.hausrat > 0 ? [{ text: "Hausrat", betragCent: g.hausrat }] : []),
      ...(g.andere > 0 ? [{ text: "Andere bewegliche Gegenstände", betragCent: g.andere }] : []),
      ...frei.filter(([, f]) => f > 0).map(([was, f]) => ({ text: `Davon steuerfrei: ${was}`, betragCent: -f })),
    ],
  };
}

/** Freibetrag für geleistete Pflege, höchstens ihr Wert (§ 13 Abs. 1 Nr. 9 ErbStG) */
export function rechnePflege(p: Pflege, wissen: Wissen): { freiCent: Cent; schritte: Rechenschritt[] } {
  const wert = "stunden" in p.leistung ? p.leistung.stunden * wissen.wert("pflegeStundensatz") : p.leistung.wert;
  const rest = wert - p.erhalten;
  if (rest <= 0) throw new SteuernFehler(`Für die Pflege kam schon so viel zurück, wie sie wert war (${alsText(wert)}), oder mehr. Dann gibt es keinen Freibetrag. Lass „pflege“ weg.`);
  const freiCent = Math.min(rest, wissen.wert("pflegeHoechstens"));
  return {
    freiCent,
    schritte: [
      { text: "stunden" in p.leistung ? `Wert der Pflege: ${p.leistung.stunden} Stunden mal ${alsText(wissen.wert("pflegeStundensatz"))}` : "Wert der Pflege laut Nachweis", betragCent: wert },
      ...(p.erhalten > 0 ? [{ text: "Dafür schon erhalten", betragCent: -p.erhalten }] : []),
      { text: `Steuerfrei, höchstens ${alsText(wissen.wert("pflegeHoechstens"))}`, betragCent: freiCent },
    ],
  };
}

export const indexText = (i: number): string => `${Math.floor(i / 10)},${i % 10}`;

/** Tag, auf den gerechnet wird, und sein Preisindex. `fehlt` ist die Meldung, wenn es den Index noch nicht gibt. */
export interface Preisstand { am: Tag; index: number | null; fehlt: string; /** Jahr, dessen Wissen die Preise liefert */ wissensjahr: number }

/** Zugewinn einer Person: Endvermögen minus Anfangsvermögen in heutigen Preisen, nie unter null (§§ 1373 bis 1375 BGB, R E 5.1 Abs. 2). */
export function zugewinnEinerPerson(wer: string, v: Vermoegensstand, beginn: Tag, preise: Preisstand, dazuEnde: Cent, schritte: Rechenschritt[]): Cent {
  const endjahr = jahrVon(preise.am);
  const inPreisenVonHeute = (betrag: Cent, tag: Tag, was: string): Cent => {
    const jahr = jahrVon(tag);
    if (betrag === 0 || jahr === endjahr) {
      schritte.push({ text: was, betragCent: betrag });
      return betrag;
    }
    const damals = verbraucherpreisindex(jahr, preise.wissensjahr);
    if (damals === null) throw new SteuernFehler(`Nicht unterstützt: Den amtlichen Jahreswert der Verbraucherpreise für ${jahr} kennt das Programm noch nicht. Ohne ihn lässt sich der Zugewinn nicht rechnen.`);
    if (preise.index === null) throw new SteuernFehler(preise.fehlt);
    const wert = anteil(betrag, preise.index, damals);
    schritte.push({ text: `${was}: ${alsText(betrag)} mal ${indexText(preise.index)} geteilt durch ${indexText(damals)}`, betragCent: wert });
    return wert;
  };
  const anfang = inPreisenVonHeute(v.anfang, beginn, `${wer}: Vermögen am Anfang`) + summe(v.dazu.map((d) => inPreisenVonHeute(d.betrag, d.am, `${wer}: geerbt oder geschenkt am ${tagAlsText(d.am)}`)));
  const ende = v.ende + dazuEnde;
  schritte.push({ text: `${wer}: Vermögen am Ende${dazuEnde > 0 ? ", mit Versicherungen und Verträgen" : ""}`, betragCent: ende });
  const gewinn = Math.max(0, ende - anfang);
  schritte.push({ text: `${wer}: Zugewinn, nie unter null`, betragCent: gewinn });
  return gewinn;
}

/**
 * Betrag, der wegen der Zugewinngemeinschaft nicht als Erwerb gilt (§ 5 Abs. 1 ErbStG).
 * `befreit` ist der steuerfreie Teil beim Überlebenden ohne die Schulden, die deshalb nicht zählen (Ländererlass vom 13.09.2021, Nr. 1).
 */
export function rechneZugewinn(z: Zugewinn, am: Tag, befreit: Cent): { freiCent: Cent; schritte: Rechenschritt[] } {
  const schritte: Rechenschritt[] = [];
  const jahr = jahrVon(am);
  const preise: Preisstand = {
    am, index: verbraucherpreisindex(jahr, jahr) ?? z.indexTodesjahr, wissensjahr: jahr,
    fehlt: `„indexTodesjahr“ fehlt: Den Jahresdurchschnitt der Verbraucherpreise für ${jahr} (2020 = 100) kennt das Programm noch nicht. Das Statistische Bundesamt veröffentlicht ihn Anfang ${jahr + 1}. Vorher lässt sich der Zugewinn nicht rechnen.`,
  };
  const verstorbener = zugewinnEinerPerson("Verstorbener", z.verstorbener, z.beginn, preise, z.vertraege, schritte);
  const ueberlebender = zugewinnEinerPerson("Überlebender", z.ueberlebender, z.beginn, preise, 0, schritte);
  const ende = z.verstorbener.ende + z.vertraege;
  const steuerwert = z.steuerwert + z.vertraege;
  const unterschied = Math.max(0, verstorbener - ueberlebender);
  // Nie mehr als das Vermögen, das am Ende da ist (§ 1378 Abs. 2 BGB)
  let forderung = Math.min(anteil(unterschied, 1, 2), Math.max(0, ende));
  schritte.push({ text: "Gedachter Ausgleich: die Hälfte des Unterschieds", betragCent: forderung });
  if (forderung === 0) return { freiCent: 0, schritte };
  if (steuerwert <= 0) throw new SteuernFehler("Nicht unterstützt: Der „steuerwert“ des Nachlasses ist null oder negativ, obwohl es einen Zugewinn gibt.");
  if (steuerwert < ende) {
    forderung = anteil(forderung, steuerwert, ende);
    schritte.push({ text: `Gekürzt, weil der steuerliche Wert niedriger ist: mal ${alsText(steuerwert)} geteilt durch ${alsText(ende)}`, betragCent: forderung });
  }
  if (befreit > 0) {
    // Mit hohen übrigen Schulden kann mehr steuerfrei sein, als der Nachlass wert ist.
    const pflichtig = Math.max(0, steuerwert - befreit);
    forderung = anteil(forderung, pflichtig, steuerwert);
    schritte.push({ text: `Gekürzt wegen Steuerfreiem: mal ${alsText(pflichtig)} geteilt durch ${alsText(steuerwert)}`, betragCent: forderung });
  }
  const freiCent = aufVolleEuro(forderung);
  schritte.push({ text: "Zählt nicht als Erbe, auf volle Euro", betragCent: freiCent });
  return { freiCent, schritte };
}

/** Diese Quellen zeigt das Ergebnis nur, wenn der Fall vorkommt. */
const NUR_WENN: Readonly<Record<string, (d: Schenkungsdatei) => boolean>> = {
  erbstg13: (d) => d.gegenstaende !== null || d.pflege !== null || d.positionen.some((p) => p.steuerfrei),
  handbuch10: (d) => d.gegenstaende !== null && d.abzuege.length > 0,
  handbuch13: (d) => d.pflege !== null,
  handbuch7: (d) => d.pflege !== null && "stunden" in d.pflege.leistung,
  steuer: (d) => d.steuerUebernahme,
  erbstg20: (d) => d.steuerUebernahme,
};

export function befreiungsquellen(d: Schenkungsdatei): Quelle[] {
  return Object.entries(befreiungswissen(d.am).datei.quellen).filter(([id]) => (NUR_WENN[id] ?? ((x) => x.zugewinn !== null))(d)).map(([, q]) => q);
}
