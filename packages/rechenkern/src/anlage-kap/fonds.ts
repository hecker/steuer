/** Fonds und ETFs in ausländischen Depots: Anlage KAP-INV mit Vorabpauschale und Teilfreistellung. */
import { type Tag, jahrVon, monatVon, naechsterWerktag, tag, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, anteil, prozent, summe } from "../gemeinsam/geld.ts";
import { type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import type { Fondsart } from "../holding/depot/format.ts";
import { abzugspflichtig } from "../holding/depot/lesen.ts";
import { vorabJeAnteil, vorabpauschale } from "../holding/depot/vorabpauschale.ts";
import { gerundetAlsText, mengeAlsText, verteile } from "../krypto/menge.ts";
import type { Fonds } from "./fonds-format.ts";
import type { Auslandsdepot, Handel } from "./format.ts";

/** Ein Teil der Anteile vom 31.12. des Vorjahres. Auf dem Vordruck hat jeder eine eigene Spalte. */
export interface Vorabteil {
  /** Monat des Kaufs im Vorjahr, null: schon früher gekauft */
  kaufmonat: number | null;
  /** in Millionstel */
  stueck: number;
  /** So viele Zwölftel zählen */
  zwoelftel: number;
  /** Je Anteil in Euro, gerundet auf vier Nachkommastellen */
  kuerzung: string;
  ergebnis: string;
  betragCent: Cent;
}

/** Je Anteil in Euro, in jeder Spalte gleich. Preise und Ausschüttungen in Cent, Rechenschritte mit vier Nachkommastellen, kaufmännisch gerundet. */
export interface Vorabschritte {
  preisAnfang: string;
  basisertrag: string;
  preisEnde: string;
  ausschuettungen: string;
  mehrbetrag: string;
  niedrigererWert: string;
  zwischenergebnis: string;
}

export interface Fondsvorab {
  /** Jahr, für das sie berechnet ist */
  jahr: number;
  zufluss: Tag;
  jeAnteil: Vorabschritte;
  /** Basiszins × 70 %, z. B. „1,603“ */
  rechnungszins: string;
  /** Preise und Ausschüttungen wie in der Datei, bei fremder Währung mit Kurs */
  preisAnfang: string;
  preisEnde: string;
  ausschuettungen: string[];
  teile: Vorabteil[];
  betragCent: Cent;
}

/** Ein Teil eines Verkaufs aus einem Kauf. Auf dem Vordruck hat jeder eine eigene Spalte. */
export interface Fondsverkaufsteil {
  kauf: Tag;
  stueck: number;
  erloesCent: Cent;
  anschaffungCent: Cent;
  verkaufskostenCent: Cent;
  vorabpauschalenCent: Cent;
  gewinnCent: Cent;
}
export interface Fondsverkauf { datum: Tag; stueck: number; teile: Fondsverkaufsteil[]; gewinnCent: Cent }

export interface Fondsergebnis {
  depot: string;
  name: string;
  isin: string;
  fondsart: Fondsart;
  ausschuettungenCent: Cent;
  vorabpauschale: Fondsvorab | null;
  verkaeufe: Fondsverkauf[];
  auslaendischeSteuerCent: Cent;
  /** Jahre ohne Angabe zur Vorabpauschale, für Anteile, die noch da sind */
  fehlendeVorabjahre: number[];
}

export const FONDSERTRAEGE = ["ausschuettung", "vorabpauschale", "verkauf"] as const;
export interface Fondszeile {
  /** Name der Zeile im Wissen */
  schluessel: string;
  formular: "Anlage KAP-INV";
  was: string;
  /** null: Zeile nicht am Vordruck geprüft */
  zeile: number | null;
  kennzahl: string | null;
  /** vor der Teilfreistellung, so steht es im Vordruck */
  wertCent: Cent;
  /** nach der Teilfreistellung, das rechnet das Finanzamt */
  steuerpflichtigCent: Cent;
}

export interface Fondsrechnung {
  fonds: Fondsergebnis[];
  ausfuellhilfe: Fondszeile[];
  /** Zeilen der Nebenrechnungen im Vordruck, null: nicht geprüft */
  nebenrechnung: Record<string, number | null>;
  steuerpflichtigCent: Cent;
  auslaendischeSteuerCent: Cent;
  /** Mindestens ein Ertrag über 0, von dem noch niemand deutsche Steuer abgezogen hat */
  mitErtrag: boolean;
}

const ART: Readonly<Record<Fondsart, { zeile: string; text: string }>> = {
  aktienfonds: { zeile: "Aktienfonds", text: "Aktienfonds" },
  mischfonds: { zeile: "Mischfonds", text: "Mischfonds" },
  immobilienfonds: { zeile: "Immobilienfonds", text: "Immobilienfonds" },
  "auslands-immobilienfonds": { zeile: "AuslandsImmobilienfonds", text: "Auslands-Immobilienfonds" },
  "sonstiger-fonds": { zeile: "SonstigerFonds", text: "sonstige Fonds" },
};
const ERTRAG = { ausschuettung: "Ausschüttungen", vorabpauschale: "Vorabpauschalen", verkauf: "Gewinne und Verluste aus Verkäufen" } as const;
const NEBENRECHNUNG = ["vorabIsin", "vorabPreisAnfang", "vorabBasisertrag", "vorabPreisEnde", "vorabAbzugPreisAnfang", "vorabAusschuettungen", "vorabMehrbetrag", "vorabNiedrigererWert", "vorabAbzugAusschuettungen", "vorabZwischenergebnis", "vorabKuerzung", "vorabErgebnis", "vorabAnteile", "vorabBetrag", "verkaufIsin", "verkaufAnteile", "verkaufErloes", "verkaufAnschaffung", "verkaufKosten", "verkaufVorabpauschalen", "verkaufGewinn"];

interface Posten {
  datum: Tag;
  stueck: number;
  kosten: Cent;
  /** Schon angesetzte Vorabpauschalen für die noch vorhandenen Anteile */
  vorab: Cent;
  /** Jahre, deren Vorabpauschale in der Datei fehlt */
  fehlt: number[];
}

const EINS = 10n ** 18n;

/** Millionstel Anteile als Menge mit 18 Nachkommastellen */
const alsMenge = (stueck: number): bigint => BigInt(stueck) * 10n ** 12n;

const zwoelftelVon = (kauf: Tag, jahr: number): number => (jahrVon(kauf) === jahr ? 13 - monatVon(kauf) : 12);

/** Verteilt die Vorabpauschale nach Anteilen und Zwölfteln auf die Käufe. */
function verteileVorab(betrag: Cent, bestand: readonly Posten[], jahr: number): Cent[] {
  return verteile(betrag, bestand.map((p) => alsMenge(p.stueck) * BigInt(zwoelftelVon(p.datum, jahr))));
}

/** Nimmt die ältesten Anteile zuerst. Der letzte Rest bekommt den letzten Cent. */
function verkaufe(v: Handel, posten: readonly Posten[]): { verkauf: Fondsverkauf; fehlt: number[] } {
  const genommen: { kauf: Tag; stueck: number; kosten: Cent; vorab: Cent }[] = [];
  const fehlt: number[] = [];
  let offen = v.stueck;
  for (const p of posten) {
    const stueck = Math.min(offen, p.stueck);
    if (stueck === 0) continue;
    const [kosten, vorab] = [anteil(p.kosten, stueck, p.stueck), anteil(p.vorab, stueck, p.stueck)];
    p.stueck -= stueck;
    p.kosten -= kosten;
    p.vorab -= vorab;
    offen -= stueck;
    genommen.push({ kauf: p.datum, stueck, kosten, vorab });
    fehlt.push(...p.fehlt);
  }
  const mengen = genommen.map((g) => alsMenge(g.stueck));
  const [erloes, gebuehren] = [verteile(v.betrag, mengen), verteile(v.gebuehren, mengen)];
  const teile = genommen.map((g, i): Fondsverkaufsteil => {
    const [e, k] = [erloes[i] ?? 0, gebuehren[i] ?? 0];
    return { kauf: g.kauf, stueck: g.stueck, erloesCent: e, anschaffungCent: g.kosten, verkaufskostenCent: k, vorabpauschalenCent: g.vorab, gewinnCent: e - k - g.kosten - g.vorab };
  });
  return { verkauf: { datum: v.datum, stueck: v.stueck, teile, gewinnCent: summe(teile.map((t) => t.gewinnCent)) }, fehlt };
}

/** Vorabpauschale des Vorjahres für alle Anteile vom 31.12., mit der Rechnung aus dem Holdingdepot */
function rechneVorab(f: Fonds, bestand: readonly Posten[], jahr: number): Fondsvorab {
  const v = f.vorjahr;
  if (v === null) throw new SteuernFehler(`${f.name}: Am 31.12.${jahr - 1} waren Anteile im Depot. Dann braucht „vorjahr“ die Preise vom Anfang und Ende des Jahres ${jahr - 1}.`);
  const zukaeufe = bestand.filter((p) => jahrVon(p.datum) === jahr - 1).map((p) => ({ monat: monatVon(p.datum), menge: alsMenge(p.stueck) }));
  const preise = { preisAnfang: v.anfang.euro, preisEnde: v.ende.euro, ausschuettung: v.ausschuettungen.reduce((s, a) => s + a.euro, 0n) };
  const betrag = vorabpauschale(bestand.reduce((s, p) => s + alsMenge(p.stueck), 0n), { ...preise, zukaeufe }, jahr);
  const w = ladeWissen("wertpapiere", jahr);
  const [faktor, basiszins] = [w.wert("basisertragFaktor"), w.wert(`basiszins${jahr - 1}`)];
  const s = vorabJeAnteil(preise, faktor, basiszins);
  const cent = (menge: bigint): string => gerundetAlsText(menge, EINS, 2);
  const schritt = (wert: bigint, teiler = 1n): string => gerundetAlsText(wert, s.nenner * EINS * teiler, 4);
  const zehntausendstel = (wert: string): bigint => BigInt(wert.replace(",", ""));
  const positiv = s.ergebnis > 0n ? s.ergebnis : 0n;
  const jePosten = verteileVorab(betrag, bestand, jahr - 1);
  const teile = new Map<number | null, Vorabteil>();
  bestand.forEach((p, i) => {
    p.vorab += jePosten[i] ?? 0;
    const kaufmonat = jahrVon(p.datum) === jahr - 1 ? monatVon(p.datum) : null;
    const zwoelftel = zwoelftelVon(p.datum, jahr - 1);
    const kuerzung = schritt(positiv * BigInt(12 - zwoelftel), 12n);
    // Der Vordruck zieht die Kürzung vom Zwischenergebnis ab. Beides einzeln gerundet ginge um 0,0001 € nicht auf.
    const ergebnis = gerundetAlsText(zehntausendstel(schritt(positiv)) - zehntausendstel(kuerzung), 10_000n, 4);
    const t = teile.get(kaufmonat) ?? { kaufmonat, stueck: 0, zwoelftel, kuerzung, ergebnis, betragCent: 0 };
    teile.set(kaufmonat, { ...t, stueck: t.stueck + p.stueck, betragCent: t.betragCent + (jePosten[i] ?? 0) });
  });
  return {
    jahr: jahr - 1, zufluss: naechsterWerktag(tag(jahr, 1, 1)),
    jeAnteil: {
      preisAnfang: cent(preise.preisAnfang), basisertrag: schritt(s.basisertrag), preisEnde: cent(preise.preisEnde), ausschuettungen: cent(preise.ausschuettung),
      mehrbetrag: schritt(s.mehrbetrag), niedrigererWert: schritt(s.niedriger), zwischenergebnis: schritt(s.ergebnis),
    },
    rechnungszins: mengeAlsText(vorabJeAnteil({ preisAnfang: 100n * EINS, preisEnde: 0n, ausschuettung: 0n }, faktor, basiszins).basisertrag / s.nenner),
    preisAnfang: v.anfang.anzeige, preisEnde: v.ende.anzeige, ausschuettungen: v.ausschuettungen.map((a) => `${tagAlsText(a.datum)}: ${a.anzeige}`),
    teile: [...teile.values()], betragCent: betrag,
  };
}

function rechneFonds(depot: string, f: Fonds, jahr: number, w: Wissen, satz: number): Fondsergebnis {
  const nachTag = (liste: readonly Handel[]): Handel[] => [...liste].sort((a, b) => a.datum.localeCompare(b.datum));
  const posten: Posten[] = nachTag(f.kaeufe).map((k) => ({ datum: k.datum, stueck: k.stueck, kosten: k.betrag + k.gebuehren, vorab: 0, fehlt: [] }));
  const offen = nachTag(f.verkaeufe);
  const ort = `${depot}, ${f.name}`;
  const verkaeufeBis = (bis: Tag): ReturnType<typeof verkaufe>[] => offen.splice(0, offen.filter((v) => v.datum <= bis).length).map((v) => verkaufe(v, posten));

  let vorab: Fondsvorab | null = null;
  for (let j = jahrVon(posten[0]?.datum ?? tag(jahr, 1, 1)); j < jahr; j++) {
    const jahresende = tag(j, 12, 31);
    verkaeufeBis(jahresende);
    const bestand = posten.filter((p) => p.stueck > 0 && p.datum <= jahresende);
    if (j === jahr - 1) {
      if (bestand.length > 0) vorab = rechneVorab(f, bestand, jahr);
      continue;
    }
    const angabe = f.fruehereVorabpauschalen.find((v) => v.jahr === j);
    if (angabe && bestand.length === 0) throw new SteuernFehler(`${ort}: Am 31.12.${j} waren keine Anteile im Depot. Für ${j} gibt es deshalb keine Vorabpauschale. Lösch den Eintrag oder prüf die Käufe.`);
    // In Jahren mit negativem Basiszins gab es keine. Im Wissen stehen nur diese Jahre.
    if (w.datei.werte[`basiszins${j}`] !== undefined && w.wert(`basiszins${j}`) < 0) {
      if (angabe && angabe.betrag > 0) throw new SteuernFehler(`${ort}: Für ${j} gab es keine Vorabpauschale, der Basiszins war negativ. Die Datei nennt ${alsText(angabe.betrag)}. Meinst du ein anderes Jahr? Genannt wird das Jahr, für das sie berechnet ist, nicht das Jahr danach.`);
      continue;
    }
    if (!angabe) for (const p of bestand) p.fehlt.push(j);
    else if (angabe.versteuert !== "nein") verteileVorab(angabe.betrag, bestand, j).forEach((cent, i) => void (bestand[i]!.vorab += cent));
  }
  for (const v of f.fruehereVorabpauschalen) {
    if (v.jahr < jahrVon(posten[0]?.datum ?? tag(jahr, 1, 1))) throw new SteuernFehler(`${ort}: Am 31.12.${v.jahr} waren keine Anteile im Depot. Für ${v.jahr} gibt es deshalb keine Vorabpauschale. Lösch den Eintrag oder prüf die Käufe.`);
  }
  if (vorab === null && f.vorjahr !== null) throw new SteuernFehler(`${ort}: Am 31.12.${jahr - 1} waren keine Anteile im Depot. Für ${jahr - 1} gibt es deshalb keine Vorabpauschale. Schreib "vorjahr": null oder prüf die Käufe.`);

  const zufluss = naechsterWerktag(tag(jahr, 1, 1));
  const imJahr = verkaeufeBis(tag(jahr, 12, 31));
  const frueh = imJahr.find(({ verkauf: v }) => v.datum <= zufluss && v.teile.some((t) => t.kauf < tag(jahr, 1, 1)));
  if (frueh) throw new SteuernFehler(`${ort}: Der Verkauf am ${tagAlsText(frueh.verkauf.datum)} liegt nicht nach dem ${tagAlsText(zufluss)}. An dem Tag gilt die Vorabpauschale für ${jahr - 1} als zugeflossen. Ob sie dann noch zählt, ist nicht eindeutig geregelt. Das wird nicht unterstützt.`);
  const fehlt = [...new Set(imJahr.flatMap((v) => v.fehlt))].sort();
  if (fehlt.length > 0) throw new SteuernFehler(`${ort}: Für den Verkauf fehlen frühere Vorabpauschalen, Jahr ${fehlt.join(", ")}. Trag sie unter „fruehereVorabpauschalen“ ein. Gab es in einem Jahr keine, schreib "0,00".`);

  return {
    depot, name: f.name, isin: f.isin, fondsart: f.fondsart, ausschuettungenCent: summe(f.ausschuettungen.map((a) => a.betrag)), vorabpauschale: vorab, verkaeufe: imJahr.map((v) => v.verkauf),
    // Höchstens 25 % von dem, was nach der Teilfreistellung bleibt (BMF-Schreiben zur Abgeltungsteuer, Rn. 148)
    auslaendischeSteuerCent: summe(f.ausschuettungen.map((a) => Math.min(a.quellensteuer - a.erstattungsanspruch, prozent(abzugspflichtig(a.betrag, f.fondsart, jahr), satz)))),
    fehlendeVorabjahre: [...new Set(posten.filter((p) => p.stueck > 0).flatMap((p) => p.fehlt))].sort(),
  };
}

const gewinnVon = (f: Fondsergebnis): Cent => summe(f.verkaeufe.map((v) => v.gewinnCent));

/** null: keine Fonds in den Depots. `satz` ist der Steuersatz auf Kapitalerträge. */
export function rechneFondsdepots(depots: readonly Auslandsdepot[], jahr: number, satz: number): Fondsrechnung | null {
  const alle = depots.flatMap((d) => d.fonds.map((f) => ({ depot: d.name, f })));
  if (alle.length === 0) return null;
  const w = ladeWissen("anlage-kap-inv", jahr);
  const fonds = alle.map(({ depot, f }) => rechneFonds(depot, f, jahr, w, satz));
  const zeile = (schluessel: string): number | null => (w.datei.zeilen[schluessel]?.status === "belegt" ? w.zeile(schluessel).zeile : null);
  const ausfuellhilfe = FONDSERTRAEGE.flatMap((ertrag) => (Object.keys(ART) as Fondsart[]).flatMap((art): Fondszeile[] => {
    const von = fonds.filter((f) => f.fondsart === art);
    const wertCent = summe(von.map((f) => (ertrag === "ausschuettung" ? f.ausschuettungenCent : ertrag === "vorabpauschale" ? f.vorabpauschale?.betragCent ?? 0 : gewinnVon(f))));
    if (wertCent === 0 && !(ertrag === "verkauf" && von.some((f) => f.verkaeufe.length > 0))) return [];
    const schluessel = `${ertrag}${ART[art].zeile}`;
    const nummer = zeile(schluessel);
    // Der Satz für Privatpersonen steht im Wissen zum Depot, weil die Bank ihn auch bei einer GmbH nimmt.
    return [{ schluessel, formular: "Anlage KAP-INV", was: `${ERTRAG[ertrag]}, ${ART[art].text}`, zeile: nummer, kennzahl: nummer === null ? null : w.zeile(schluessel).kennzahl, wertCent, steuerpflichtigCent: abzugspflichtig(wertCent, art, jahr) }];
  }));
  return {
    fonds, ausfuellhilfe, nebenrechnung: Object.fromEntries(NEBENRECHNUNG.map((s) => [s, zeile(s)])),
    steuerpflichtigCent: summe(ausfuellhilfe.map((z) => z.steuerpflichtigCent)), auslaendischeSteuerCent: summe(fonds.map((f) => f.auslaendischeSteuerCent)),
    mitErtrag: fonds.some((f) => f.ausschuettungenCent > 0 || (f.vorabpauschale?.betragCent ?? 0) > 0 || f.verkaeufe.some((v) => v.teile.some((t) => t.gewinnCent > 0))),
  };
}

export function fondshinweise(depots: readonly Auslandsdepot[], r: Fondsrechnung, jahr: number, satz: number): string[] {
  const fonds = depots.flatMap((d) => d.fonds);
  const ausschuettungen = fonds.flatMap((f) => f.ausschuettungen.map((a) => ({ ...a, hoechstens: prozent(abzugspflichtig(a.betrag, f.fondsart, jahr), satz) })));
  const nichtErklaert = fonds.flatMap((f) => f.fruehereVorabpauschalen.filter((v) => v.versteuert === "nein" && v.betrag > 0).map((v) => `${f.name} ${v.jahr}`));
  const unter = fonds.some((f) => f.fruehereVorabpauschalen.some((v) => v.versteuert === "unter-pauschbetrag"));
  const luecken = r.fonds.filter((f) => f.fehlendeVorabjahre.length > 0).map((f) => `${f.name} ${f.fehlendeVorabjahre.join(", ")}`);
  const steuerBelegt = ladeWissen("anlage-kap-inv", jahr).datei.werte["steuerInAnlageKap"]?.status === "belegt";
  const zufluss = naechsterWerktag(tag(jahr + 1, 1, 1));
  return [
    "Fonds: In die Anlage KAP-INV gehören die Beträge vor der Teilfreistellung. Den freien Teil zieht das Finanzamt ab. In dieser Rechnung ist er schon abgezogen.",
    `Die Vorabpauschale für ${jahr} gilt erst am ${tagAlsText(zufluss)} als zugeflossen. Sie gehört in die Erklärung für ${jahr + 1}, wenn du die Fonds am 31.12.${jahr} noch hattest.`,
    ...(r.fonds.some((f) => f.vorabpauschale !== null) ? ["Heb die Rechnung zur Vorabpauschale und die Steuererklärung auf. Beim Verkauf zählt sie nur, wenn du zeigen kannst, dass sie erklärt war."] : []),
    ...(luecken.length > 0 ? [`Für diese Jahre steht keine Vorabpauschale in der Datei: ${luecken.join("; ")}. Am Ergebnis für ${jahr} ändert das nichts. Prüf, ob sie in der Erklärung für das Jahr danach stand. Beim Verkauf brauchst du die Angabe unter „fruehereVorabpauschalen“.`] : []),
    ...(nichtErklaert.length > 0 ? [`ACHTUNG: Diese Vorabpauschalen waren laut Datei nicht versteuert und mindern den Gewinn aus dem Verkauf nicht: ${nichtErklaert.join("; ")}. Fehlten sie in einer alten Erklärung, kann eine Berichtigung nötig sein (§ 153 AO). Frag das Finanzamt oder eine Steuerberatung.`] : []),
    ...(unter ? ["Für eine frühere Vorabpauschale, die nicht erklärt war, musst du zeigen können, dass alle Kapitalerträge des Jahres unter dem Sparer-Pauschbetrag lagen."] : []),
    ...(ausschuettungen.some((a) => a.quellensteuer - a.erstattungsanspruch > a.hoechstens) ? [`Bei mindestens einer Ausschüttung war die ausländische Steuer höher als ${satz} % des steuerpflichtigen Teils. Mehr wird nicht angerechnet.`] : []),
    ...(ausschuettungen.some((a) => a.quellensteuer > 0) ? [`Ausländische Steuer auf Fonds gehört in die Anlage KAP, nicht in die Anlage KAP-INV. Sie ist dort schon eingerechnet.${steuerBelegt ? "" : ` Für ${jahr} haben wir das noch nicht am Vordruck geprüft.`}`] : []),
    "Die Fondsart bestimmt den freien Teil. Sie steht im Verkaufsprospekt oder Jahresbericht, nicht im Namen des Fonds. Heb den Nachweis auf.",
  ];
}
