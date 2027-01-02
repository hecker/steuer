import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, anteil, summe } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { werbungskostenOderPauschbetrag } from "../gemeinsam/pauschbetrag.ts";
import { volleEuroAuf } from "../gemeinsam/prozentsatz.ts";
import type { AnlageNAngaben, Versorgungsbezug } from "./format.ts";

export interface VersorgungErgebnis {
  bezuegeCent: Cent;
  freibetragCent: Cent;
  zuschlagCent: Cent;
  /** Mit Gewerkschaft */
  werbungskostenCent: Cent;
  abzug: "werbungskosten" | "pauschbetrag";
  /** 102 €, höchstens was nach den Freibeträgen übrig ist, ohne Gewerkschaft */
  pauschbetragCent: Cent;
  /** Werbungskosten oder Pauschbetrag von 102 €, ab 2026 dazu die Gewerkschaft */
  abzugCent: Cent;
  einkuenfteCent: Cent;
  rechenweg: string[];
}

const prozentText = (satz: number): string => `${String(satz).replace(".", ",")} %`;

/** Pension und Betriebsrente vom früheren Arbeitgeber: Versorgungsfreibetrag, Zuschlag und eigener Pauschbetrag (§ 19 Abs. 2, § 9a Satz 1 Nr. 1 Buchst. b EStG) */
export function rechneVersorgung(a: Pick<AnlageNAngaben, "jahr" | "lohnsteuerbescheinigungen" | "versorgungWerbungskosten" | "versorgungGewerkschaft">): VersorgungErgebnis | null {
  const bezuege = a.lohnsteuerbescheinigungen.flatMap((b) => (b.versorgung ? [{ ...b.versorgung, name: b.arbeitgeber }] : []));
  if (bezuege.length === 0) return null;
  const w = ladeWissen("rente", a.jahr);
  // Endet eine Zahlung, bevor die andere beginnt, kann es dieselbe Pension von einer neuen Zahlstelle sein. Dann dürfen sich die Freibeträge nicht addieren.
  const nacheinander = (v: Versorgungsbezug): boolean => bezuege.some((x) => x.letzterMonat < v.ersterMonat);
  if (bezuege.some(nacheinander)) throw new SteuernFehler("Eine Pension oder Betriebsrente endete, bevor die andere begann. War es dieselbe von einer anderen Zahlstelle, zählt der Freibetrag nur einmal. Das zeigen die Bescheinigungen nicht, deshalb wird es nicht unterstützt. Bitte an eine Steuerberatung oder einen Lohnsteuerhilfeverein wenden.");

  const je = bezuege.map((v) => {
    const [satz = 0, hoechstens = 0, zuschlag = 0] = w.kohorte("versorgung", v.jahr);
    const freibetrag = Math.min(volleEuroAuf(v.bemessungsgrundlage, satz), hoechstens);
    return { v, satz, hoechstens, freibetrag, zuschlag: Math.min(zuschlag, Math.max(0, v.bemessungsgrundlage - freibetrag)) };
  });
  const [, hoechstens = 0, hoechsterZuschlag = 0] = w.kohorte("versorgung", Math.min(...bezuege.map((v) => v.jahr)));
  const voll = { freibetrag: Math.min(summe(je.map((x) => x.freibetrag)), hoechstens), zuschlag: Math.min(summe(je.map((x) => x.zuschlag)), hoechsterZuschlag) };
  // Gekürzt wird nur für Monate, in denen keiner gezahlt wurde (BMF-Schreiben vom 19.08.2013, Rz. 176). Alle überschneiden sich, dazwischen gibt es also keine Lücke.
  const dauer = Math.max(...bezuege.map((v) => v.letzterMonat)) - Math.min(...bezuege.map((v) => v.ersterMonat)) + 1;
  const bezuegeCent = summe(bezuege.map((v) => v.betrag));
  const freibetragCent = Math.min(anteil(voll.freibetrag, dauer, 12), bezuegeCent);
  const zuschlagCent = Math.min(anteil(voll.zuschlag, dauer, 12), bezuegeCent - freibetragCent);
  const pauschbetrag = Math.min(w.wert("pauschbetragVersorgung"), bezuegeCent - freibetragCent - zuschlagCent);
  const { tatsaechlich, abzugCent } = werbungskostenOderPauschbetrag(a.versorgungWerbungskosten, a.versorgungGewerkschaft, pauschbetrag, w.wert("gewerkschaftZusaetzlich") === 1);
  return {
    bezuegeCent, freibetragCent, zuschlagCent, werbungskostenCent: a.versorgungWerbungskosten + a.versorgungGewerkschaft, abzug: tatsaechlich ? "werbungskosten" : "pauschbetrag", pauschbetragCent: pauschbetrag, abzugCent, einkuenfteCent: bezuegeCent - freibetragCent - zuschlagCent - abzugCent,
    rechenweg: [
      ...je.map((x) => `${x.v.name}: Versorgungsfreibetrag ${prozentText(x.satz)} von ${alsText(x.v.bemessungsgrundlage)}, höchstens ${alsText(x.hoechstens)}, ergibt ${alsText(x.freibetrag)}. Zuschlag ${alsText(x.zuschlag)}`),
      ...(je.length > 1 ? [`Zusammen gilt höchstens der Betrag für den ersten Beginn: Freibetrag ${alsText(voll.freibetrag)}, Zuschlag ${alsText(voll.zuschlag)}`] : []),
      ...(dauer < 12 ? [`Nur in ${dauer} von 12 Monaten gezahlt: Freibetrag ${alsText(freibetragCent)}, Zuschlag ${alsText(zuschlagCent)}`] : []),
      `${tatsaechlich ? "Werbungskosten" : abzugCent > pauschbetrag ? "Pauschbetrag für Werbungskosten und dazu die Gewerkschaft (§ 9a Satz 3 EStG)" : "Pauschbetrag für Werbungskosten"}: ${alsText(abzugCent)}`,
    ],
  };
}
