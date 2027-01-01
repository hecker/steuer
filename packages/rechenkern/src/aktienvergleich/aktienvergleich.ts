import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, anteil, summe } from "../gemeinsam/geld.ts";
import { type Quelle, type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import { EIN_PROZENT } from "../holding/format.ts";
import { abgerundet, vomHundert } from "../holding/steuern.ts";
import { AKTIEN_NICHT_UNTERSTUETZT } from "./format.ts";
import { leseAktienvergleich } from "./lesen.ts";

export interface Privatjahr { dividendeCent: Cent; verkaufsgewinnCent: Cent; steuerCent: Cent; nachgelegtCent: Cent; wertEndeCent: Cent }

export interface Holdingjahr {
  dividendeCent: Cent;
  verkaufsgewinnCent: Cent;
  kostenCent: Cent;
  /** Gewinn für die Körperschaftsteuer vor Abzug alter Verluste */
  einkommenCent: Cent;
  koerperschaftsteuerCent: Cent;
  solidaritaetszuschlagCent: Cent;
  gewerbesteuerCent: Cent;
  nachgelegtCent: Cent;
  wertEndeCent: Cent;
}

export interface Vergleichsjahr { jahr: number; koerperschaftsteuersatz: number; privat: Privatjahr; holding: Holdingjahr }

export interface Aktienvergleich {
  art: "aktienvergleich";
  name: string;
  von: number;
  bis: number;
  verlauf: Vergleichsjahr[];
  /** Eigenes Geld, auf beiden Wegen gleich viel */
  eingezahltCent: Cent;
  privat: { steuernCent: Cent; nachVerkaufCent: Cent; verlustCent: Cent };
  holding: {
    steuernCent: Cent;
    kostenCent: Cent;
    bleibtInHoldingCent: Cent;
    einlagenrueckzahlungCent: Cent;
    ausschuettungCent: Cent;
    steuerAusschuettungCent: Cent;
    privatAusgeschuettetCent: Cent;
  };
  annahmen: string[];
  hinweise: string[];
  nichtUnterstuetzt: readonly string[];
  quellen: Quelle[];
}

/** 25 % und Solidaritätszuschlag auf Kapitalerträge nach dem Pauschbetrag */
export function abgeltungsteuer(ertraege: Cent, pauschbetrag: Cent, w: Wissen): Cent {
  const steuer = vomHundert(Math.max(ertraege - pauschbetrag, 0), w.wert("abgeltungsteuer"));
  return steuer + abgerundet(steuer, w.wert("soli"), 1);
}

export function koerperschaftsteuersatz(jahr: number, w: Wissen): number {
  return w.wert(`koerperschaftsteuer${Math.min(Math.max(jahr, 2027), 2032)}`);
}

const wachse = (wert: Cent, satz: number): Cent => anteil(wert, 100 * EIN_PROZENT + satz, 100 * EIN_PROZENT);
const vomWert = (wert: Cent, satz: number): Cent => anteil(wert, satz, 100 * EIN_PROZENT);

export function berechneAktienvergleich(inhalt: string): Aktienvergleich {
  const d = leseAktienvergleich(inhalt);
  const w = ladeWissen("aktienvergleich", d.startjahr);
  const verlauf: Vergleichsjahr[] = [];
  const privat = { wert: d.anlagebetrag, kaufkosten: d.anlagebetrag, verlust: 0 };
  const holding = { wert: d.anlagebetrag - d.gruendungskosten, kaufkosten: d.anlagebetrag - d.gruendungskosten, verlustvortrag: 0 };
  let eingezahlt = d.anlagebetrag;

  for (let i = 0; i < d.jahre; i++) {
    const jahr = d.startjahr + i;
    const letztes = i === d.jahre - 1;

    // Holding. Unter 1 % ist die Dividende immer Streubesitz: voll steuerpflichtig, ohne weitere Hinzurechnung bei der Gewerbesteuer.
    const dividende = vomWert(holding.wert, d.dividende);
    const kurs = wachse(holding.wert, d.kursentwicklung);
    const gewinn = letztes ? kurs - holding.kaufkosten : 0;
    // Ein Verlust aus dem Verkauf ist nicht abziehbar (§ 8b Abs. 3 Satz 3 KStG).
    const einkommen = summe([dividende, vomHundert(Math.max(gewinn, 0), w.wert("nichtAbziehbarVerkauf")), -d.laufendeKosten]);
    if (einkommen > w.wert("verlustSockel") && holding.verlustvortrag > 0) {
      throw new SteuernFehler(`Holding ${jahr}: Der Gewinn liegt über 1 Million €, und es gibt Verluste aus Vorjahren. Der begrenzte Verlustabzug wird hier nicht unterstützt.`);
    }
    const abzug = Math.min(holding.verlustvortrag, Math.max(einkommen, 0));
    holding.verlustvortrag += Math.max(-einkommen, 0) - abzug;
    const zuVersteuern = Math.max(einkommen, 0) - abzug;
    const satz = koerperschaftsteuersatz(jahr, w);
    const kst = abgerundet(zuVersteuern, satz, w.wert("rundungKoerperschaftsteuer"));
    const soli = abgerundet(kst, w.wert("soli"), 1);
    const messbetrag = abgerundet(abgerundet(zuVersteuern, 100, w.wert("rundungGewerbeertrag")), w.wert("messzahl"), w.wert("rundungMessbetrag"));
    const gewst = abgerundet(messbetrag, d.hebesatz, 1);
    const uebrig = summe([dividende, -d.laufendeKosten, -kst, -soli, -gewst]);
    // Im letzten Jahr deckt der Verkauf einen Fehlbetrag. Vorher legt der Gesellschafter ihn ein, und privat wird gleich viel angelegt.
    const nachgelegt = letztes ? 0 : Math.max(-uebrig, 0);
    holding.wert = summe([kurs, uebrig, nachgelegt]);
    holding.kaufkosten += uebrig + nachgelegt;
    eingezahlt += nachgelegt;

    const pDividende = vomWert(privat.wert, d.dividende);
    const pKurs = wachse(privat.wert, d.kursentwicklung);
    const pGewinn = letztes ? pKurs - privat.kaufkosten : 0;
    // Verluste aus Aktien mindern keine Dividenden (§ 20 Abs. 6 Satz 4 EStG).
    privat.verlust = Math.max(-pGewinn, 0);
    const pSteuer = abgeltungsteuer(pDividende + Math.max(pGewinn, 0), d.freierPauschbetrag, w);
    privat.wert = summe([pKurs, pDividende, -pSteuer, nachgelegt]);
    privat.kaufkosten += pDividende - pSteuer + nachgelegt;

    verlauf.push({
      jahr, koerperschaftsteuersatz: satz,
      privat: { dividendeCent: pDividende, verkaufsgewinnCent: pGewinn, steuerCent: pSteuer, nachgelegtCent: nachgelegt, wertEndeCent: privat.wert },
      holding: {
        dividendeCent: dividende, verkaufsgewinnCent: gewinn, kostenCent: d.laufendeKosten, einkommenCent: einkommen, koerperschaftsteuerCent: kst,
        solidaritaetszuschlagCent: soli, gewerbesteuerCent: gewst, nachgelegtCent: nachgelegt, wertEndeCent: holding.wert,
      },
    });
  }
  if (holding.wert < 0) throw new SteuernFehler("Die Kosten der Holding sind höher als ihr ganzes Vermögen. Ein Vergleich ergibt so keinen Sinn.");

  // Erst der Gewinn, dann die Einlagen (§ 27 Abs. 1 Satz 3 KStG). Die Rückzahlung der Einlagen ist steuerfrei.
  const ausschuettung = Math.max(holding.wert - eingezahlt, 0);
  const steuerAusschuettung = abgeltungsteuer(ausschuettung, d.freierPauschbetrag, w);
  const bis = d.startjahr + d.jahre - 1;
  return {
    art: "aktienvergleich", name: d.name, von: d.startjahr, bis, verlauf, eingezahltCent: eingezahlt,
    privat: { steuernCent: summe(verlauf.map((v) => v.privat.steuerCent)), nachVerkaufCent: privat.wert, verlustCent: privat.verlust },
    holding: {
      steuernCent: summe(verlauf.flatMap((v) => [v.holding.koerperschaftsteuerCent, v.holding.solidaritaetszuschlagCent, v.holding.gewerbesteuerCent])),
      kostenCent: d.laufendeKosten * d.jahre + d.gruendungskosten, bleibtInHoldingCent: holding.wert,
      einlagenrueckzahlungCent: holding.wert - ausschuettung, ausschuettungCent: ausschuettung, steuerAusschuettungCent: steuerAusschuettung,
      privatAusgeschuettetCent: holding.wert - steuerAusschuettung,
    },
    annahmen: [
      "Dividende und Kurs entwickeln sich jedes Jahr gleich, wie in der Datei angegeben. In Wirklichkeit schwanken sie, auch stark nach unten.",
      `Dividenden werden nach Steuern am Jahresende wieder in dieselben Aktien gesteckt. Verkauft wird alles Ende ${bis}.`,
      "Reichen die Dividenden nicht für die Kosten der Holding, legt der Gesellschafter den Rest ein. Privat wird dann gleich viel zusätzlich angelegt.",
      "Die Gründungskosten mindern das Geld, aber keine Steuer. Die laufenden Kosten sind voll abziehbar.",
      "„Privat ausgeschüttet“ heißt: Die Holding zahlt danach alles aus, zuerst den Gewinn, dann die Einlagen. Einlagen sind nur steuerfrei, wenn das Finanzamt sie im Einlagekonto festgestellt hat. Für Stammkapital ist eine Herabsetzung oder Auflösung nötig, ihre Kosten fehlen hier.",
      "Einbehaltene Kapitalertragsteuer bekommt die Holding im selben Jahr voll angerechnet.",
    ],
    hinweise: [
      "Das ist eine Rechnung mit deinen Annahmen, keine Empfehlung. Andere Annahmen können das Ergebnis umdrehen.",
      `Alle Sätze sind geltendes Recht mit Stand 01.01.2027, auch für spätere Jahre${bis >= 2028 ? ". Die Körperschaftsteuer sinkt danach von 15 % auf 14 % (2028), 13 % (2029), 12 % (2030), 11 % (2031) und 10 % (ab 2032)" : ""}. Ein Gesetz kann das ändern.`,
      `Dividenden sind in der Holding voll zu versteuern, weil sie weniger als ${w.wert("streubesitzGrenze")} % der Firma hält. Nur Gewinne aus dem Verkauf sind zu 95 % frei. Ab ${w.wert("streubesitzGrenze")} % und ab ${w.wert("schachtelGrenze")} % gelten für Dividenden andere Regeln.`,
      ...(privat.verlust > 0 ? ["Privat bleibt ein Verlust aus Aktien. Er mindert nur spätere Gewinne aus Aktien und ist hier nicht bewertet. In der Holding mindert der Verlust keine Steuer."] : []),
    ],
    nichtUnterstuetzt: AKTIEN_NICHT_UNTERSTUETZT, quellen: Object.values(w.datei.quellen),
  };
}
