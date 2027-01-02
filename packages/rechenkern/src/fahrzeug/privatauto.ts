/** Kosten eines Autos, das dir privat gehört: Wie viel Vorsteuer ist abziehbar? (UStAE 15.2c Abs. 3, 15.23 Abs. 2, 4 und 7) */
import { istVermietung } from "../buchungen/bereich.ts";
import type { Anlage, Ausgabe, Buchhaltung, Buchung, Firma } from "../buchungen/format.ts";
import { abziehbareVorsteuer } from "../buchungen/gemischt.ts";
import { kleinBeimKauf } from "../buchungen/kaufstatus.ts";
import { jahrVon } from "../gemeinsam/datum.ts";
import { alsText, summe } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { type Fahrzeug, PRIVATKOSTEN, type Privatfahrzeug, type Privatkosten } from "./format.ts";

/** Fahrten für den Betrieb im Sinn der Regeln: alles außer rein privat. Wege zum Betrieb zählen mit (BMF-Schreiben vom 18.11.2009, Rn. 1; UStAE 15.23 Abs. 2). */
export const betrieblich = (k: { gesamt: number; privat: number }): number => k.gesamt - k.privat;

const ganz = (p: Privatkosten): boolean => p.endsWith("-betriebsfahrt");
const nenne = (l: readonly Buchung[]): string => l.map((x) => `„${x.id}“`).join(", ");

/** Unter 10 % sind Gegenstände wie Reifen nicht abziehbar (§ 15 Abs. 1 Satz 2 UStG). Kraftstoff und Leistungen werden auch dann geteilt (UStAE 15.2c Abs. 3, 15.23 Abs. 4). */
const zuWenig = (f: Privatfahrzeug, jahr: number): boolean => betrieblich(f.kilometer) * 100 < ladeWissen("fahrzeug", jahr).wert("privatautoTeileAb") * f.kilometer.gesamt;

export function ergaenzeVorsteuerAnteil(buchungen: readonly Buchung[], fahrzeuge: readonly Fahrzeug[], jahr: number): Buchung[] {
  return buchungen.map((b) => {
    const f = b.art === "ausgabe" && b.privatauto ? fahrzeuge.find((x) => x.id === b.fahrzeug) : undefined;
    if (b.art !== "ausgabe" || !b.privatauto || f?.zuordnung !== "privat") return b;
    const zaehler = ganz(b.privatauto) ? f.kilometer.gesamt : b.privatauto === "teile" && zuWenig(f, jahr) ? 0 : betrieblich(f.kilometer);
    return { ...b, vorsteuerAnteil: { zaehler, nenner: f.kilometer.gesamt } };
  });
}

export function pruefePrivatkosten({ firma, jahr }: Buchhaltung, f: Privatfahrzeug, eigene: readonly (Ausgabe | Anlage)[], fehler: string[], hinweise: string[]): void {
  const mit: (Ausgabe & { privatauto: Privatkosten })[] = [];
  for (const x of eigene) {
    const melde = (text: string): void => void fehler.push(`Buchung „${x.id}“: ${text}`);
    if (x.art === "anlage") {
      melde("Das Auto ist privat. Der Kauf gehört dann nicht in die Datei, und daraus gibt es keine Vorsteuer. Lass die Buchung weg.");
      continue;
    }
    if (x.kategorie !== "fahrtkosten" && x.kategorie !== "kfzLeasing") {
      melde(`„${x.kategorie}“ passt nicht zu einem privaten Auto. Versicherung, Kfz-Steuer und Zinsen sind mit den Kilometersätzen abgegolten und enthalten keine Vorsteuer. Lass die Buchung weg.`);
      continue;
    }
    if (kleinBeimKauf(firma, x) || !x.vorsteuerabzug || x.steuerfall === "ohne-umsatzsteuer") {
      melde("Ohne Vorsteuerabzug zählt diese Ausgabe nicht: Das Auto ist privat, und mit den Kilometersätzen sind die Kosten abgegolten. Lass die Buchung weg. Kleinunternehmer ziehen keine Vorsteuer ab.");
      continue;
    }
    const { privatauto } = x;
    if (!privatauto) {
      melde(`Das Auto ist privat. Für die Vorsteuer fehlt „privatauto“. Möglich sind: ${PRIVATKOSTEN.join(", ")}. Mit „betriebsfahrt“ nur, was allein für Fahrten des Betriebs verbraucht oder dabei beschädigt wurde.`);
      continue;
    }
    if ((privatauto === "leasing") !== (x.kategorie === "kfzLeasing")) melde("Leasingraten brauchen „kategorie“: „kfzLeasing“ und „privatauto“: „leasing“, alle anderen Kosten „fahrtkosten“.");
    if (x.korrektur) melde("Gutschriften zu Kosten eines privaten Autos werden nicht unterstützt. Es zählt der Anteil aus dem Jahr der ersten Rechnung.");
    if (!ganz(privatauto) && jahrVon(x.leistungsdatum) !== jahr) melde(`Die Leistung liegt ${jahrVon(x.leistungsdatum)}, die Kilometer in der Datei gelten für ${jahr}. Der Anteil lässt sich so nicht rechnen. Lass die Buchung weg, dann fehlt nur diese Vorsteuer. In der EÜR ändert sich nichts.`);
    mit.push({ ...x, privatauto });
  }
  if (mit.length === 0) return;

  const fahrten = betrieblich(f.kilometer);
  if (fahrten === 0) fehler.push(`Fahrzeug „${f.id}“: Laut „kilometer“ gab es keine Fahrt für den Betrieb. Dann ist aus ${nenne(mit)} keine Vorsteuer abziehbar. Bitte prüfen oder die Buchungen weglassen.`);
  const art = (p: Privatkosten): Ausgabe[] => mit.filter((x) => x.privatauto === p && jahrVon(x.leistungsdatum) === jahr);
  const [anteilig, direkt] = [art("tanken"), art("tanken-betriebsfahrt")];
  if (anteilig.length > 0 && direkt.length > 0) fehler.push(`Fahrzeug „${f.id}“: „tanken“ (${nenne(anteilig)}) und „tanken-betriebsfahrt“ (${nenne(direkt)}) gehen nicht zusammen. Die Fahrten für den Betrieb stecken schon im Anteil und würden doppelt zählen. Nimm für das ganze Jahr einen der beiden Wege.`);

  const hinweis = (text: string): void => void hinweise.push(`„${f.id}“: ${text}`);
  const geteilt = mit.filter((x) => !ganz(x.privatauto) && !(x.privatauto === "teile" && zuWenig(f, jahr)));
  const voll = mit.filter((x) => ganz(x.privatauto));
  const teile = mit.filter((x) => x.privatauto === "teile");
  const steuer = (l: readonly Ausgabe[]): string => `${alsText(summe(l.map((x) => abziehbareVorsteuer(firma, x))))} von ${alsText(summe(l.map((x) => x.steuer)))}`;
  if (geteilt.length > 0) hinweis(`Von der Umsatzsteuer aus ${nenne(geteilt)} zählen ${steuer(geteilt)} als Vorsteuer: ${fahrten} von ${f.kilometer.gesamt} km waren für den Betrieb, mit den Wegen zum Betrieb. Die Kilometer gelten für das ganze Jahr. Vor Jahresende sind sie eine Annahme, z. B. nach dem Vorjahr. Trag vor der Jahreserklärung die echten ein, sie gleicht den Unterschied aus. Heb Aufzeichnungen zu Zielen und Kilometern auf.`);
  if (voll.length > 0) hinweis(`Aus ${nenne(voll)} zählt die ganze Umsatzsteuer als Vorsteuer. Das gilt nur, wenn der Kraftstoff allein für Fahrten des Betriebs verbraucht wurde oder der Schaden auf einer solchen Fahrt entstand. Heb den Nachweis auf: Tag, Ziel, Grund und Kilometer.`);
  if (teile.length > 0 && zuWenig(f, jahr)) hinweis(`Aus ${nenne(teile)} ist keine Vorsteuer abziehbar: Das Auto fährt zu weniger als ${ladeWissen("fahrzeug", jahr).wert("privatautoTeileAb")} % für den Betrieb (§ 15 Abs. 1 Satz 2 UStG).`);
  if (mit.some((x) => x.privatauto === "leasing")) hinweis("Beim Leasing zählen hier nur die laufenden Raten. Eine Sonderzahlung wird nicht unterstützt, buch sie nicht.");
}

const TANKEN = /\btank|tanken|benzin|diesel|kraftstoff|sprit|ladesäule|ladestrom|werkstatt|reifen|ölwechsel|inspektion/i;

/** Wer Kilometer bucht und Tanken daneben, zählt doppelt. Wer nichts davon bucht, soll wissen, dass es Vorsteuer geben kann. */
export function hinweisTanken({ firma, buchungen, fahrzeuge = [] }: Buchhaltung): string[] {
  if (firma.rechtsform === "gbr" || firma.rechtsform === "ug" || firma.rechtsform === "gmbh") return [];
  const mitKilometern = buchungen.some((x) => x.art === "kilometer");
  if (fahrzeuge.some((f) => f.zuordnung === "betrieb") || (!mitKilometern && fahrzeuge.length === 0)) return [];
  const daneben = buchungen.filter((x) => x.art === "ausgabe" && !x.fahrzeug && !istVermietung(x) && x.kategorie === "fahrtkosten" && TANKEN.test(x.text));
  if (daneben.length > 0) return [`Gehören diese Kosten zu deinem privaten Auto? ${nenne(daneben)}. Dann zählen sie neben den Kilometersätzen doppelt. Trag „fahrzeug“ und „privatauto“ ein oder lass sie weg.`];
  if (firma.umsatzsteuer === "kleinunternehmer" || buchungen.some((x) => x.art === "ausgabe" && x.privatauto)) return [];
  return ["Mit dem privaten Auto für den Betrieb gefahren? Aus Tanken, Werkstatt und Leasing kann ein Teil der Vorsteuer abziehbar sein. Wie du das einträgst, steht in docs/buchungsdatei.md unter „Privates Auto“."];
}

/**
 * Die Kosten zählen nicht. Gezahlte Vorsteuer ist sonst Betriebsausgabe (H 9b EStH). Ob das neben der Pauschale gilt, ist offen: Sie steht
 * „anstelle der tatsächlichen Aufwendungen“, und Zeile 58 meint Vorsteuer „auf die Betriebsausgaben“. Das Programm lässt sie weg, der Gewinn ist dann eher zu hoch.
 */
export function euerHinweise(firma: Firma, bezahlt: readonly Ausgabe[]): string[] {
  if (bezahlt.length === 0) return [];
  const vorsteuer = summe(bezahlt.map((x) => abziehbareVorsteuer(firma, x)));
  const unfall = bezahlt.filter((x) => x.privatauto === "unfall-betriebsfahrt");
  return [
    `Kosten deines privaten Autos (${nenne(bezahlt)}, zusammen ${alsText(summe(bezahlt.map((x) => x.netto + x.steuer)))}) sind nicht abgezogen. Dafür zählen die Kilometersätze. Was davon vom Geschäftskonto bezahlt wurde, gehört als „privatentnahme“ in die Datei, falls es dort noch fehlt.`,
    ...(vorsteuer === 0 ? [] : [`Die abgezogene Vorsteuer daraus, ${alsText(vorsteuer)}, steht nicht als Ausgabe in der EÜR, obwohl du dadurch weniger Umsatzsteuer zahlst. Gezahlte Vorsteuer ist sonst eine Ausgabe (H 9b EStH). Ob das auch neben den Kilometersätzen gilt, steht dort nicht. Der Gewinn ist dadurch eher zu hoch. Frag im Zweifel das Finanzamt.`]),
    ...(unfall.length === 0 ? [] : [`Unfallkosten (${nenne(unfall)}) können neben den Kilometersätzen zählen (H 9.5 LStH). Das rechnet das Programm nicht, der Gewinn ist dann zu hoch.`]),
  ];
}
