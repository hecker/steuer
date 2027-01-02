/** Prüft alle Zeilen zusammen: Vorzeichen, doppelte Geschäfte, eigene Steuerzeilen. */
import type { Rohzeile, Zeilenart } from "./format.ts";
import { type Zeilenmeldungen, zeilenText } from "./meldungen.ts";
import { betragVon } from "./zahl.ts";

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

/** Dasselbe Geschäft in zwei Dateien zählt sonst zweimal. In einer Datei können es zwei echte Ausführungen sein. */
export function pruefeDoppelte(zeilen: readonly Rohzeile[], m: Zeilenmeldungen): string[] {
  const gesehen = new Map<string, Rohzeile[]>();
  for (const z of zeilen) {
    if (!HANDEL.includes(z.art) && z.nummer === null) continue;
    const schluessel = z.nummer !== null ? `nr ${z.nummer}` : JSON.stringify([z.tag, z.zeit, z.art, z.kennungen, String(betragVon(z.stueck ?? 0n)), String(betragVon(z.betrag)), z.waehrung]);
    const erste = gesehen.get(schluessel);
    if (!erste) { gesehen.set(schluessel, [z]); continue; }
    const vorher = erste.find((e) => z.nummer !== null || e.datei !== z.datei);
    if (vorher) m.melde(z.datei, z.zeile, `Dasselbe Geschäft steht schon in ${vorher.datei}, Zeile ${vorher.zeile}. Überschneiden sich die Dateien? Nimm jeden Zeitraum und jedes Geschäft nur einmal.`, true);
    erste.push(z);
  }
  const gleiche = [...gesehen.values()].filter((g) => g.length > 1 && g[0]?.nummer === null);
  return gleiche.map((g) => `${g[0]?.datei}, ${zeilenText(g.map((z) => z.zeile))}: gleicher Tag, gleiche Stücke, gleicher Betrag. Alle zählen. Sind es wirklich mehrere Geschäfte?`);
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
