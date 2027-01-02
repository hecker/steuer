/** Prüft alle Zeilen zusammen: Vorzeichen, doppelte Geschäfte, eigene Steuerzeilen. */
import { plusTage, tagAlsText } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";
import type { Rohzeile, Zeilenart } from "./format.ts";
import { type Zeilenmeldungen, zeilenText } from "./meldungen.ts";
import { alsCent, betragVon } from "./zahl.ts";

type Schema = Partial<Record<Zeilenart, 1 | -1>>;

/** Dateien schreiben Beträge entweder ohne Vorzeichen, aus Sicht des Kontos oder aus Sicht des Depots. */
const BETRAG_SCHEMEN: readonly Schema[] = [
  { kauf: 1, verkauf: 1, dividende: 1, zinsen: 1, gebuehr: 1, steuer: 1, steuererstattung: 1 },
  { kauf: -1, verkauf: 1, dividende: 1, zinsen: 1, gebuehr: -1, steuer: -1, steuererstattung: 1 },
  { kauf: 1, verkauf: -1, dividende: 1, zinsen: 1, gebuehr: -1, steuer: -1, steuererstattung: 1 },
];
const STUECK_SCHEMEN: readonly Schema[] = [{ kauf: 1, verkauf: 1 }, { kauf: 1, verkauf: -1 }];

function pruefeSchema(zeilen: readonly Rohzeile[], wert: (z: Rohzeile) => bigint | null, schemen: readonly Schema[], text: string, m: Zeilenmeldungen): void {
  const falsch = schemen.map((schema) => zeilen.filter((z) => {
    const soll = z.art === "hand" ? undefined : schema[z.art];
    const ist = wert(z) ?? 0n;
    return soll !== undefined && ist !== 0n && (ist > 0n ? 1 : -1) !== soll;
  }));
  // Passen zwei Sichtweisen gleich gut, ist unklar, welche Zeile falsch ist. Dann werden alle genannt.
  const wenigste = Math.min(...falsch.map((f) => f.length));
  for (const z of zeilen.filter((x) => falsch.some((f) => f.length === wenigste && f.includes(x)))) m.melde(z.datei, z.zeile, text, true);
}

/** Ein Storno sieht oft aus wie ein Kauf mit umgekehrtem Vorzeichen. Er darf nicht als zweiter Kauf zählen. */
export function pruefeVorzeichen(zeilen: readonly Rohzeile[], m: Zeilenmeldungen): void {
  pruefeSchema(zeilen, (z) => z.betrag, BETRAG_SCHEMEN, "Das Vorzeichen des Betrags passt nicht zu den anderen Zeilen. Ist es ein Storno, eine Erstattung oder gezahlte Zinsen? Bei einem Storno gehören beide Zeilen unter „selbst“.", m);
  pruefeSchema(zeilen, (z) => z.stueck, STUECK_SCHEMEN, "Das Vorzeichen der Stückzahl passt nicht zu den anderen Zeilen. Ist es ein Storno? Dann gehören beide Zeilen unter „selbst“.", m);
}

const HANDEL: readonly (Zeilenart | "hand")[] = ["kauf", "verkauf", "dividende", "zinsen", "gebuehr", "steuer", "steuererstattung"];

interface Vergleichszeile { z: Rohzeile; stueck: bigint; vor: Cent; nach: Cent }

/** Betrag vor und nach Gebühren und Steuern, damit auch brutto gegen netto auffällt */
function zumVergleich(z: Rohzeile): Vergleichszeile {
  const abzug = Object.values(z.steuern).reduce((x, y) => x + y, z.gebuehrenInEuro ? 0n : z.gebuehren);
  const betrag = betragVon(z.betrag);
  const mehr = z.art === "kauf" ? abzug : -abzug;
  const [vor, nach] = z.betragIst === "vor-abzug" ? [betrag, betrag + mehr] : [betrag - mehr, betrag];
  return { z, stueck: betragVon(z.stueck ?? 0n), vor: alsCent(vor), nach: alsCent(nach) };
}

/** Eine Datei zeigt vielleicht weniger Nachkommastellen als die andere. */
function gleicheStuecke(a: Vergleichszeile, b: Vergleichszeile): boolean {
  const stellen = Math.min(a.z.stueckStellen, b.z.stueckStellen);
  return betragVon(a.stueck - b.stueck) <= (stellen < 3 ? 0n : 10n ** BigInt(18 - stellen) / 2n);
}

function gleicherBetrag(a: Vergleichszeile, b: Vergleichszeile): boolean {
  const gleich = (x: Cent, y: Cent): boolean => Math.abs(x - y) <= 1;
  // Nennt nur eine Datei die Abzüge, kann der Betrag der anderen davor oder danach gemeint sein.
  const einseitig = a.vor === a.nach || b.vor === b.nach;
  return a.z.waehrung === b.z.waehrung && (gleich(a.vor, b.vor) || (einseitig && (gleich(a.vor, b.nach) || gleich(a.nach, b.vor))));
}

/** Nur wenn beide eine Uhrzeit haben, kann sie zwei Geschäfte unterscheiden. Manche Dateien lassen die Sekunden weg. */
function gleicheZeit(a: Rohzeile, b: Rohzeile): boolean {
  if (a.zeit === "" || b.zeit === "") return true;
  return a.zeit === b.zeit || (a.zeit.slice(0, 5) === b.zeit.slice(0, 5) && (a.zeit.endsWith(":00") || b.zeit.endsWith(":00")));
}

/**
 * So viele Tage dürfen zwei Dateien für dasselbe Geschäft auseinanderliegen, z. B. Handelstag und Valuta oder Zahltag und Buchungstag.
 * Börsengeschäfte werden spätestens am zweiten Geschäftstag danach erfüllt (Art. 5 Abs. 2 VO (EU) Nr. 909/2014). Vor Ostern sind das
 * sechs Tage: Gründonnerstag bis Mittwoch. Ab sieben Tagen wäre jeder wöchentliche Sparplan verdächtig.
 */
const TAGE_ABSTAND = 6;
const ABSTAENDE = Array.from({ length: TAGE_ABSTAND }, (_, i) => [-i - 1, i + 1]).flat();

/** Zwei Zeilen aus zwei Dateien, die vielleicht dasselbe Geschäft sind. Entscheiden muss der Mensch. */
export interface Verdacht { z: Rohzeile; vorher: Rohzeile }

/** Beide zählen, deshalb steht das unter „Noch offen“. */
export function verdachtAlsText(verdacht: readonly Verdacht[]): string[] {
  const text = (liste: readonly Verdacht[], mitTag: boolean, grund: string): string[] => {
    const stelle = (z: Rohzeile): string => `${z.datei}, Zeile ${z.zeile}${mitTag ? ` (${tagAlsText(z.tag)})` : ""}`;
    const paare = liste.slice(0, 5).map((v) => `${stelle(v.z)} und ${stelle(v.vorher)}`).join("; ");
    return liste.length === 0 ? [] : [`Vielleicht dasselbe Geschäft in zwei Dateien: ${paare}${liste.length > 5 ? ` und ${liste.length - 5} weitere` : ""}. ${grund} Das Programm behandelt sie als verschiedene Geschäfte. Prüf das, bevor du etwas übernimmst.`];
  };
  return [
    ...text(verdacht.filter((v) => v.z.tag === v.vorher.tag), false, "Tag und Wertpapier sind gleich, Betrag oder Uhrzeit nicht."),
    ...text(verdacht.filter((v) => v.z.tag !== v.vorher.tag), true, "Art, Wertpapier und Betrag sind gleich, die Tage liegen nah beieinander. Manche Dateien nennen den Handelstag oder Zahltag, andere den Tag der Buchung."),
  ];
}

/**
 * Dasselbe Geschäft in zwei Dateien zählt sonst zweimal. In einer Datei können es zwei echte Ausführungen sein.
 * Die Dateien dürfen verschieden aufgebaut sein, deshalb zählen die fertigen Werte. `wer` nennt das Wertpapier einheitlich.
 */
export function pruefeDoppelte(zeilen: readonly Rohzeile[], wer: (z: Rohzeile) => string, m: Zeilenmeldungen): { hinweise: string[]; verdacht: Verdacht[] } {
  const nummern = new Map<string, Rohzeile>();
  const inDatei = new Map<string, Rohzeile[]>();
  const gruppen = new Map<string, Vergleichszeile[]>();
  const verdacht: Verdacht[] = [];
  const doppelt = (z: Rohzeile, vorher: Rohzeile): void => m.melde(z.datei, z.zeile, `Dasselbe Geschäft steht schon in ${vorher.datei}, Zeile ${vorher.zeile}. Überschneiden sich die Dateien? Nimm jeden Zeitraum und jedes Geschäft nur einmal.`, true);
  for (const z of zeilen) {
    if (z.nummer !== null) {
      const vorher = nummern.get(z.nummer);
      if (vorher) doppelt(z, vorher);
      else nummern.set(z.nummer, z);
      continue;
    }
    if (!HANDEL.includes(z.art)) continue;
    const genau = JSON.stringify([z.datei, z.tag, z.zeit, z.art, z.kennungen, String(betragVon(z.stueck ?? 0n)), String(betragVon(z.betrag)), z.waehrung]);
    const gleiche = inDatei.get(genau);
    if (gleiche) gleiche.push(z);
    else inDatei.set(genau, [z]);

    const name = wer(z);
    const schluessel = (tag: string): string => JSON.stringify([tag, z.art, name]);
    const v = zumVergleich(z);
    const gruppe = gruppen.get(schluessel(z.tag)) ?? [];
    const handel = z.art === "kauf" || z.art === "verkauf";
    const passt = (x: Vergleichszeile): boolean => x.z.datei !== z.datei && (!handel || gleicheStuecke(x, v));
    const andere = gruppe.filter(passt);
    const vorher = andere.find((x) => gleicherBetrag(x, v) && gleicheZeit(x.z, z));
    if (vorher) doppelt(z, vorher.z);
    else if (andere[0] && (handel || z.art === "dividende")) verdacht.push({ z, vorher: andere[0].z });
    for (const tage of ABSTAENDE) {
      const nah = gruppen.get(schluessel(plusTage(z.tag, tage)))?.find((x) => passt(x) && (gleicherBetrag(x, v) || (x.z.waehrung === z.waehrung && Math.abs(x.nach - v.nach) <= 1)));
      if (nah) { verdacht.push({ z, vorher: nah.z }); break; }
    }
    gruppe.push(v);
    gruppen.set(schluessel(z.tag), gruppe);
  }
  const gleiche = [...inDatei.values()].filter((g) => g.length > 1);
  return { hinweise: gleiche.map((g) => `${g[0]?.datei}, ${zeilenText(g.map((z) => z.zeile))}: gleicher Tag, gleiche Stücke, gleicher Betrag. Alle zählen. Sind es wirklich mehrere Geschäfte?`), verdacht };
}

/**
 * Manche Anbieter buchen die einbehaltene Steuer in einer eigenen Zeile. Sie gehört nur dann sicher zu einer Dividende,
 * wenn es am selben Tag genau eine zum selben Wertpapier gibt, in derselben Währung und noch ohne Steuer.
 */
export function ordneSteuernZu(zeilen: readonly Rohzeile[]): { zeilen: Rohzeile[]; zugeordnet: ReadonlyMap<Rohzeile, Rohzeile> } {
  const schluessel = (z: Rohzeile): string => JSON.stringify([z.tag, z.kennungen, z.waehrung]);
  const gruppen = new Map<string, { dividenden: Rohzeile[]; steuern: Rohzeile[] }>();
  for (const z of zeilen) {
    if (z.kennungen.length === 0 || (z.art !== "dividende" && z.art !== "steuer")) continue;
    const g = gruppen.get(schluessel(z)) ?? { dividenden: [], steuern: [] };
    (z.art === "dividende" ? g.dividenden : g.steuern).push(z);
    gruppen.set(schluessel(z), g);
  }
  const zugeordnet = new Map<Rohzeile, Rohzeile>();
  const neu = new Map<Rohzeile, Rohzeile>();
  for (const { dividenden: [d, ...weitere], steuern: [s, ...mehr] } of gruppen.values()) {
    if (!d || !s || weitere.length + mehr.length > 0 || Object.values(d.steuern).some((x) => x !== 0n)) continue;
    zugeordnet.set(s, d);
    // Die Dividende steht hier vor der Steuer da, denn die hat ihre eigene Zeile.
    const betrag = betragVon(d.betrag) + (d.betragIst === "nach-abzug" ? d.gebuehren : 0n);
    neu.set(d, { ...d, betrag, betragIst: "vor-abzug", steuern: { ...d.steuern, steuern: betragVon(s.betrag) } });
  }
  return { zeilen: zeilen.map((z) => neu.get(z) ?? z), zugeordnet };
}
