import type { Buchhaltung } from "../buchungen/format.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText } from "../gemeinsam/geld.ts";
import { type Quelle, ladeWissen } from "../gemeinsam/wissen.ts";
import { FIRMENWAGEN_LOHN_NICHT_UNTERSTUETZT } from "./format.ts";
import { grundwert } from "./monate.ts";
import { firmenwagen, lohnTeiler, monatsumsatz, monatswerte, zaehleFirmenwagenmonate } from "./ueberlassung.ts";

export interface FirmenwagenMonat {
  /** z. B. „2026-07“ */
  monat: string;
  privatCent: Cent;
  wegeCent: Cent;
  /** Lohn, den das Lohnprogramm versteuert */
  lohnCent: Cent;
  /** Grundlage der Umsatzsteuer, Kennzahl 81 */
  umsatzNettoCent: Cent;
  umsatzsteuerCent: Cent;
}

export interface FirmenwagenEintrag {
  id: string;
  text: string;
  person: string;
  /** 1: ganz, 2: Hälfte, 4: Viertel. Gilt nur für den Lohn. */
  teiler: number;
  entfernung: number | null;
  monate: FirmenwagenMonat[];
  lohnCent: Cent;
  umsatzNettoCent: Cent;
  umsatzsteuerCent: Cent;
  rechenweg: string[];
}

export interface Firmenwagenrechnung {
  art: "firmenwagen";
  jahr: number;
  firma: string;
  fahrzeuge: FirmenwagenEintrag[];
  hinweise: string[];
  quellen: Quelle[];
  nichtUnterstuetzt: readonly string[];
}

const QUELLEN: ReadonlySet<string> = new Set(["estg8", "kfzLohn", "ekfz", "ekfz2025", "ustae", "vga"]);

const euro = (c: Cent): string => alsText(c);

/** Private Nutzung von Firmenwagen: Werte für die Lohnabrechnung und die Umsatzsteuer, je Monat */
export function berechneFirmenwagen(b: Buchhaltung): Firmenwagenrechnung {
  const alle = firmenwagen(b);
  if (alle.length === 0) throw new SteuernFehler("In der Buchungsdatei steht kein Auto mit „zuordnung“: „ueberlassen“. Wie das geht, steht in docs/buchungsdatei.md unter „Firmenwagen“.");
  const w = ladeWissen("fahrzeug", b.jahr);
  const { monate } = zaehleFirmenwagenmonate(b);
  const fahrzeuge = alle.map((f): FirmenwagenEintrag => {
    const t = lohnTeiler(b, f);
    if (typeof t === "string") throw new SteuernFehler(`Fahrzeug „${f.id}“: ${t}`);
    const grund = grundwert(f.listenpreis, t, w);
    const lohn = monatswerte(f, grund, b.jahr);
    const umsatz = monatsumsatz(f, b.jahr);
    const km = f.ueberlassung.entfernung;
    const lohnCent = lohn.privatCent + lohn.wegeCent;
    const liste = (monate.get(f.id) ?? []).map((m): FirmenwagenMonat => ({
      monat: `${b.jahr}-${String(m).padStart(2, "0")}`, ...lohn, lohnCent, umsatzNettoCent: umsatz.nettoCent, umsatzsteuerCent: umsatz.bruttoCent - umsatz.nettoCent,
    }));
    const wege = (g: Cent): string => (km === null ? "" : ` + ${euro(g)} × 0,0${w.wert("lohnWegeSatz")} % × ${km} km`);
    return {
      id: f.id, text: f.text, person: f.ueberlassung.person, teiler: t, entfernung: km, monate: liste,
      lohnCent: lohnCent * liste.length, umsatzNettoCent: umsatz.nettoCent * liste.length, umsatzsteuerCent: (umsatz.bruttoCent - umsatz.nettoCent) * liste.length,
      rechenweg: [
        `Lohn: Listenpreis ${euro(f.listenpreis)}${t === 1 ? "" : t === w.wert("viertelTeiler") ? ", davon ein Viertel" : ", davon die Hälfte"}, auf volle 100 € abgerundet: ${euro(grund)}`,
        `Lohn je Monat: ${euro(grund)} × ${w.wert("lohnPrivatSatz")} %${wege(grund)} = ${euro(lohnCent)}`,
        `Umsatzsteuer: voller Listenpreis, auf volle 100 € abgerundet: ${euro(umsatz.grundCent)}`,
        `Umsatzsteuer je Monat: ${euro(umsatz.grundCent)} × ${w.wert("lohnPrivatSatz")} %${wege(umsatz.grundCent)} = ${euro(umsatz.bruttoCent)} brutto, darin ${euro(umsatz.nettoCent)} netto und ${euro(umsatz.bruttoCent - umsatz.nettoCent)} Umsatzsteuer`,
      ],
    };
  });
  const beteiligt = alle.some((f) => f.ueberlassung.gesellschafter);
  return {
    art: "firmenwagen", jahr: b.jahr, firma: b.firma.name, fahrzeuge,
    hinweise: [
      "Trag den Lohn je Monat in dein Lohnprogramm ein oder gib ihn dem Lohnbüro. Er kommt zum Gehalt dazu und erhöht Lohnsteuer und meist auch Beiträge. Ausgezahlt wird er nicht.",
      "Die Umsatzsteuer trägt die Gesellschaft. Sie steht schon in „ustva“ und „ust-jahr“, buch sie nicht noch einmal. Dort wird auf volle Euro abgerundet, deshalb können Cent abweichen.",
      "Auch ein angefangener Monat zählt ganz (R 8.1 Abs. 9 Nr. 1 Satz 4 LStR).",
      ...(alle.some((f) => f.ueberlassung.entfernung !== null) ? ["Die Firma kann den Lohn für Wege zur Arbeit zum Teil pauschal mit 15 % versteuern (§ 40 Abs. 2 Satz 2 EStG). Das rechnet das Lohnprogramm."] : []),
      "Waren die echten Kosten des Autos im Jahr kleiner als der Lohn hier, ist er zu hoch. Dann zählen nur die Kosten, wenn sie nachgewiesen sind (BMF-Schreiben vom 03.03.2022, Rn. 8). Das rechnet das Programm nicht.",
      ...(beteiligt ? ["Bei Gesellschaftern prüft das Finanzamt, ob auch eine fremde Person das Auto zu diesen Bedingungen bekommen hätte. Heb den Vertrag, den Beschluss und die Lohnabrechnungen auf. Sonst droht eine verdeckte Gewinnausschüttung (BMF-Schreiben vom 03.04.2012)."] : []),
      "Der Jahresabschluss („gmbh“, „buecher“) bucht diesen Lohn und die Umsatzsteuer selbst. Trag ihn nicht noch einmal als Buchung ein.",
    ],
    quellen: Object.entries(w.datei.quellen).filter(([id]) => QUELLEN.has(id)).map(([, q]) => q),
    nichtUnterstuetzt: FIRMENWAGEN_LOHN_NICHT_UNTERSTUETZT,
  };
}
