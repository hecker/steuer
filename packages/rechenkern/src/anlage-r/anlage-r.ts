import { jahrVon, tagAlsText } from "../gemeinsam/datum.ts";
import { type Cent, alsText, summe } from "../gemeinsam/geld.ts";
import { werbungskostenOderPauschbetrag } from "../gemeinsam/pauschbetrag.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import type { AnlageRAngaben } from "./format.ts";
import { ERSTES_JAHR, type Rentenwerte, rechneRente } from "./rente.ts";

export interface AnlageREintrag {
  /** 1 für die erste und zweite Rente, 2 für die dritte und vierte */
  blatt: number;
  was: string;
  /** null: Zeile nicht am Vordruck geprüft */
  zeile: number | null;
  kennzahl: string | null;
  eingabe: string;
}

export interface AnlageR {
  art: "anlage-r";
  jahr: number;
  name: string;
  renten: Rentenwerte[];
  rentenbetragCent: Cent;
  steuerpflichtigCent: Cent;
  /** Mit Gewerkschaft */
  werbungskostenCent: Cent;
  /** Höchstens so hoch wie der steuerpflichtige Teil */
  pauschbetragCent: Cent;
  abzug: "werbungskosten" | "pauschbetrag";
  abzugCent: Cent;
  /** Sonstige Einkünfte aus diesen Renten (§ 22 Nr. 1 EStG), kann negativ sein */
  einkuenfteCent: Cent;
  /** Gehört in die Anlage Vorsorgeaufwand */
  vorsorge: { krankenCent: Cent; pflegeCent: Cent; erstattetCent: Cent; zuschussCent: Cent };
  rechenweg: string[];
  ausfuellhilfe: AnlageREintrag[];
  hinweise: string[];
  nichtUnterstuetzt: readonly string[];
}

/** Erkennt das Programm nicht selbst. */
export const ANLAGE_R_NICHT_UNTERSTUETZT: readonly string[] = [
  "Wie viel Einkommensteuer auf die Rente zu zahlen ist. Das rechnet der Befehl „est“ mit dieser Datei",
  "Ob der Rentenbetrag und der Anpassungsbetrag stimmen. Sie kommen aus der Mitteilung des Rententrägers",
  "Ob eine frühere Rente aus derselben Versicherung in „vorhergehende“ fehlt",
];

/** Steuerpflichtiger Teil der Renten einer Person für die Anlage R. Die Steuer selbst wird hier nicht gerechnet. */
export function berechneAnlageR(a: AnlageRAngaben): AnlageR {
  const w = ladeWissen("rente", a.jahr);
  const renten = a.renten.map((r) => rechneRente(r, w));
  const steuerpflichtig = summe(renten.map((r) => r.steuerpflichtigCent));
  const pauschbetrag = Math.min(w.wert("pauschbetragRente"), steuerpflichtig);
  const zusaetzlich = w.wert("gewerkschaftZusaetzlich") === 1;
  const { tatsaechlich: mitKosten, abzugCent: abzug } = werbungskostenOderPauschbetrag(a.werbungskosten, a.gewerkschaft, pauschbetrag, zusaetzlich);

  const rechenweg = renten.flatMap((r, i) => {
    const vorher = a.renten[i]?.vorhergehende;
    const beginn = r.massgebendesJahr === jahrVon(r.beginn) ? `Beginn ${tagAlsText(r.beginn)}`
      : vorher && jahrVon(vorher.ende) >= ERSTES_JAHR ? `Beginn ${tagAlsText(r.beginn)}, wegen der früheren Rente zählt das Jahr ${r.massgebendesJahr}`
      : `Beginn ${tagAlsText(r.beginn)}, vor ${ERSTES_JAHR} gilt der Prozentsatz von ${ERSTES_JAHR}`;
    const satz = `${String(r.anteil).replace(".", ",")} %`;
    return [
      `${r.name}: ${beginn}, steuerpflichtig sind ${satz} (§ 22 Nr. 1 Satz 3 Buchst. a EStG).`,
      r.anpassungsbetragCent > 0
        ? `${r.name}: (${alsText(r.rentenbetragCent)} − Erhöhungen ${alsText(r.anpassungsbetragCent)}) × ${satz} + Erhöhungen ${alsText(r.anpassungsbetragCent)} = ${alsText(r.steuerpflichtigCent)}. Steuerfrei bleiben ${alsText(r.steuerfreiCent)}.`
        : `${r.name}: ${alsText(r.rentenbetragCent)} × ${satz} = ${alsText(r.steuerpflichtigCent)}. Steuerfrei bleiben ${alsText(r.steuerfreiCent)}.`,
    ];
  });
  rechenweg.push(mitKosten ? `Werbungskosten: ${alsText(abzug)}, mehr als der Pauschbetrag.` : `Pauschbetrag für Werbungskosten: ${alsText(pauschbetrag)} (§ 9a Satz 1 Nr. 3 EStG).${abzug > pauschbetrag ? ` Die Gewerkschaft zählt zusätzlich: ${alsText(a.gewerkschaft)} (§ 9a Satz 3 EStG).` : ""}`);

  const ausfuellhilfe: AnlageREintrag[] = [];
  const eintrag = (schluessel: string, blatt: number, was: string, eingabe: string): void => {
    const z = w.datei.zeilen[schluessel];
    const belegt = z?.status === "belegt" ? z : null;
    ausfuellhilfe.push({ blatt, was, zeile: belegt?.zeile ?? null, kennzahl: belegt?.kennzahl ?? null, eingabe });
  };
  a.renten.forEach((r, i) => {
    const [blatt, spalte] = [Math.floor(i / 2) + 1, (i % 2) + 1];
    eintrag(`betrag${spalte}`, blatt, `${r.name}: Rentenbetrag`, alsText(r.rentenbetrag));
    if (r.anpassungsbetrag > 0) eintrag(`anpassung${spalte}`, blatt, `${r.name}: Rentenanpassungsbetrag`, alsText(r.anpassungsbetrag));
    eintrag(`beginn${spalte}`, blatt, `${r.name}: Beginn der Rente`, tagAlsText(r.beginn));
    if (r.vorhergehende) {
      eintrag(`vorBeginn${spalte}`, blatt, `${r.name}: Vorhergehende Rente, Beginn`, tagAlsText(r.vorhergehende.beginn));
      eintrag(`vorEnde${spalte}`, blatt, `${r.name}: Vorhergehende Rente, Ende`, tagAlsText(r.vorhergehende.ende));
    }
  });
  const kosten = a.werbungskosten + a.gewerkschaft;
  if (kosten > 0) eintrag("werbungskosten", 1, a.gewerkschaft > 0 ? "Werbungskosten zu den Renten, mit Gewerkschaft" : "Werbungskosten zu den Renten", alsText(kosten));

  const ohneAnpassung = a.renten.filter((r) => r.art !== "gesetzlich" && r.anpassungsbetrag === 0 && a.jahr > Math.max(jahrVon(r.beginn) + 1, ERSTES_JAHR));
  const hinweise = [
    ...(zusaetzlich && a.gewerkschaft > 0 ? [`Die Gewerkschaft zählt ab 2026 zusätzlich zum Pauschbetrag. Hat das Formular dafür ein eigenes Feld, trag ${alsText(a.gewerkschaft)} dort ein. Den Vordruck für ${a.jahr} haben wir noch nicht geprüft.`] : []),
    ...(a.renten.some((r) => r.art === "gesetzlich") ? ["Nimm Rentenbetrag und Anpassungsbetrag aus der „Information über die Meldung an die Finanzverwaltung“ der Deutschen Rentenversicherung, nicht vom Kontoauszug. Dort steht nur, was nach Abzug der Krankenversicherung ankommt."] : []),
    ...ohneAnpassung.map((r) => `${r.name}: „anpassungsbetrag“ ist 0,00. Ist die Rente seit dem Jahr nach dem Beginn gestiegen, ist die Erhöhung voll steuerpflichtig und gehört dort hinein. Der Betrag steht in der Mitteilung des Rententrägers.`),
    "Der Zuschlag aus der Grundrente und Renten der gesetzlichen Unfallversicherung sind steuerfrei (§ 3 Nr. 1 und 14a EStG). Sie gehören nicht in „rentenbetrag“.",
    "Der Rententräger meldet die Rente selbst an das Finanzamt. Viele Felder der Anlage R kannst du deshalb leer lassen. Vergleiche am Ende den Bescheid mit diesen Zahlen.",
    ...(ausfuellhilfe.some((e) => e.eingabe.includes(",") && !e.eingabe.includes(",00")) ? ["Die Anlage R nimmt nur ganze Euro. Wie zu runden ist, haben wir amtlich nicht belegt. Das Programm zeigt deshalb Cent."] : []),
  ];
  return {
    art: "anlage-r", jahr: a.jahr, name: a.name, renten, rentenbetragCent: summe(renten.map((r) => r.rentenbetragCent)), steuerpflichtigCent: steuerpflichtig,
    werbungskostenCent: kosten, pauschbetragCent: pauschbetrag, abzug: mitKosten ? "werbungskosten" : "pauschbetrag", abzugCent: abzug, einkuenfteCent: steuerpflichtig - abzug,
    vorsorge: { krankenCent: a.vorsorge.kranken, pflegeCent: a.vorsorge.pflege, erstattetCent: a.vorsorge.erstattet, zuschussCent: a.vorsorge.zuschuss },
    rechenweg, ausfuellhilfe, hinweise, nichtUnterstuetzt: ANLAGE_R_NICHT_UNTERSTUETZT,
  };
}
